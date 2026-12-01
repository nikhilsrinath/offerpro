import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { orgStore } from '../services/orgStore';
import { setBaseCurrency } from '../shared/currency.js';
import { createOrganization as provisionOrganization } from '../services/orgProvisioning';

export const OrgContext = createContext({});

export const OrgProvider = ({ children }) => {
  const { user, needsOnboarding } = useAuth();
  const [organizations, setOrganizations] = useState([]);
  const [activeOrg, setActiveOrg] = useState(null);
  const [loading, setLoading] = useState(true);

  // Set during render, not in an effect, so the children rendering below
  // already format amounts in the org's currency on this same pass. Only when
  // it changes: the recipient portal sets the sender's currency itself, and an
  // unrelated re-render here must not put it back.
  const appliedCurrency = useRef();
  if (activeOrg && appliedCurrency.current !== activeOrg.currency) {
    appliedCurrency.current = activeOrg.currency;
    setBaseCurrency(activeOrg.currency);
  }

  useEffect(() => {
    if (user && !needsOnboarding) {
      fetchOrganizations();
    } else {
      setOrganizations([]);
      setActiveOrg(null);
      orgStore.clear();
      setLoading(false);
    }
  }, [user, needsOnboarding]);

  // One query replaces the previous four-source fallback (localStorage, the
  // Firestore `memberships` collection, the `users/{uid}.organizations` map and
  // the legacy RTDB path), which existed because those sources disagreed.
  // RLS scopes `memberships` to the caller, so no user_id filter is needed.
  const fetchOrganizationIds = async () => {
    const { data, error } = await supabase
      .from('memberships')
      .select('org_id')
      .order('created_at', { ascending: true });

    if (error) throw error;
    return (data || []).map((row) => row.org_id);
  };

  const fetchOrganizations = async () => {
    setLoading(true);
    try {
      const organizationIds = await fetchOrganizationIds();

      // No membership means no organization. There is no "local workspace"
      // fallback any more: it minted `local_${uid}` ids that are not UUIDs and
      // fail every foreign key. An orgless user belongs in onboarding, which
      // AuthContext.needsOnboarding already routes to.
      if (organizationIds.length === 0) {
        setOrganizations([]);
        setActiveOrg(null);
        return;
      }

      // Only the active (first) organization is loaded in full. Every org used
      // to be loaded in full here, one after another, and then the first one
      // again: a single-company login fetched everything twice and each extra
      // company added another full load before the first screen. The others
      // need only their own row (RLS hides soft-deleted ones and non-members).
      const { data: rows, error: rowsError } = await supabase
        .from('organizations').select('*').in('id', organizationIds);
      if (rowsError) throw rowsError;
      const byId = new Map((rows || []).map((r) => [r.id, r]));
      const visible = organizationIds.filter((id) => byId.has(id));

      // The first org in membership order that loads becomes active; one that
      // cannot be loaded is skipped, as before.
      const asOrg = (id, p) => ({ id, name: p.company_name || 'Untitled Organization', ...p });
      let active = null;
      const skipped = new Set();
      for (const orgId of visible) {
        const profile = await orgStore.load(orgId);
        if (profile && Object.keys(profile).length > 0) { active = asOrg(orgId, profile); break; }
        skipped.add(orgId);
      }
      const orgs = active
        ? [active, ...visible.filter((id) => id !== active.id && !skipped.has(id)).map((id) => asOrg(id, byId.get(id)))]
        : [];

      setOrganizations(orgs);
      if (orgs.length > 0) setActiveOrg(orgs[0]);
    } catch (err) {
      console.warn('Could not fetch organizations:', err);
      setOrganizations([]);
      setActiveOrg(null);
    } finally {
      setLoading(false);
    }
  };

  const createOrganization = async (name) => {
    const orgId = await provisionOrganization(name, {
      company_name: name,
      company_email: user?.email || '',
    });

    await orgStore.load(orgId);
    const profile = orgStore.getProfile();
    const org = { id: orgId, name: profile?.company_name || name, ...profile };

    setOrganizations((prev) => [...prev, org]);
    setActiveOrg(org);
    return org;
  };

  const updateOrganization = async (orgId, updates) => {
    await orgStore.updateProfile(updates);
    const updatedOrg = {
      ...(activeOrg || {}),
      id: orgId,
      name: updates.company_name || activeOrg?.name || activeOrg?.company_name || 'Untitled Organization',
      ...updates,
    };
    setActiveOrg(updatedOrg);
    setOrganizations((prev) => prev.map((org) => (org.id === orgId ? { ...org, ...updatedOrg } : org)));
  };

  return (
    <OrgContext.Provider value={{ organizations, activeOrg, setActiveOrg, loading, createOrganization, updateOrganization, fetchOrganizations }}>
      {children}
    </OrgContext.Provider>
  );
};

export const useOrg = () => useContext(OrgContext);

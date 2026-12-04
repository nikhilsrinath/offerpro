import React, { useMemo, useState } from 'react';
import { ExternalLink, Pencil, Plus, TrendingUp, TrendingDown } from 'lucide-react';
import { Panel, Btn, Modal, Field, Input, Select, Grid, ConfirmBtn } from '../../ui/edge';
import { useT } from '../../ui/edgeUtils';
import { useToast } from '../../shared/Toast';
import { orgStore } from '../../../services/orgStore';
import {
    PLATFORMS, platformOf, count, latestFigures, sumOf, change, monthKey, monthLabel, engagementRate, accountLink, webLink, socialError,
} from './socialModel';
import { useProjectRows, useSocialAccess } from './socialHooks';
import { FormError, PlatformBadge, PlatformNumbers } from './socialUi';
import { MetricSheet } from './SocialAnalytics';

/* ══════════════════════════════════════════════════════════════════════════
   Social › Overview › Our Accounts: the brand's own profiles on each
   platform (0125), a card each: the platform's mark, the handle, the latest
   followers from Analytics with the change on the month before, and Visit
   Profile (a new tab). A click on the card opens the platform's numbers month
   by month, the same figures as Analytics. Competitors have their own page.
   ══════════════════════════════════════════════════════════════════════════ */

// The order the panel lists platforms in: as the platform list.
const RANK = Object.fromEntries(PLATFORMS.map((p, i) => [p.id, i]));

export default function SocialAccounts({ project }) {
    const t = useT();
    const accounts = useProjectRows('social_accounts', project.id);
    const metrics = useProjectRows('social_metrics', project.id);
    const access = useSocialAccess(project);
    const [editing, setEditing] = useState(null);
    // The account whose numbers are open, and the month being added or edited.
    const [viewing, setViewing] = useState(null);
    const [metric, setMetric] = useState(null);
    const blankMonth = (platform) => ({ project_id: project.id, platform, period: monthKey(new Date()) });

    const rows = useMemo(() => [...accounts].sort((a, b) =>
        (RANK[a.platform] ?? 99) - (RANK[b.platform] ?? 99) || String(a.created_at).localeCompare(String(b.created_at))), [accounts]);
    // Analytics keeps one set of figures a platform, so they belong to an
    // account only when it is the platform's one account.
    const { figuresOf, month } = useMemo(() => {
        const latest = latestFigures(metrics);
        const per = Object.fromEntries(latest.rows.map((r) => [r.platform, r]));
        const on = accounts.reduce((m, a) => ({ ...m, [a.platform]: (m[a.platform] || 0) + 1 }), {});
        return { figuresOf: (a) => (on[a.platform] === 1 ? per[a.platform] || null : null), month: latest.month };
    }, [accounts, metrics]);

    if (!rows.length && !access.edit) return null;
    const total = sumOf(rows.map((a) => figuresOf(a)?.now), 'followers');
    const platforms = new Set(rows.map((a) => a.platform)).size;
    const add = () => setEditing({ project_id: project.id, platform: 'instagram', handle: '', url: '' });
    const note = rows.length ? [
        `${rows.length} account${rows.length === 1 ? '' : 's'} on ${platforms} platform${platforms === 1 ? '' : 's'}`,
        total != null && `${count(total)} followers in all`,
    ].filter(Boolean).join(' · ') : undefined;

    return (
        <Panel title="Our Accounts" note={note}
            actions={access.edit && rows.length > 0 && <Btn size="sm" onClick={add}><Plus size={13} /> Add an Account</Btn>}>
            <div style={{ display: 'grid', gap: 12, padding: 14, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 250px), 1fr))' }}>
                {rows.map((a) => (
                    <AccountCard key={a.id} account={a} figures={figuresOf(a)} month={month}
                        onEdit={access.edit ? () => setEditing(a) : null}
                        onOpen={() => setViewing(a)}
                        onFigures={access.edit ? () => { setViewing(a); setMetric(blankMonth(a.platform)); } : null} />
                ))}
                {access.edit && rows.length === 0 && (
                    <button type="button" onClick={add} style={{
                        all: 'unset', boxSizing: 'border-box', cursor: 'pointer', minHeight: 150, borderRadius: 12,
                        border: '1.5px dashed ' + t.lineStrong, display: 'grid', placeItems: 'center', textAlign: 'center',
                        padding: 16, color: t.dim, fontSize: 12.5,
                    }}>
                        <span style={{ display: 'grid', justifyItems: 'center', gap: 8 }}>
                            <span style={{ display: 'flex', gap: 6 }}>
                                {['instagram', 'facebook', 'linkedin', 'youtube'].map((id) => <PlatformBadge key={id} id={id} size={28} />)}
                            </span>
                            <span style={{ fontWeight: 600, color: t.text }}>Add the brand’s social media accounts</span>
                            <span>A link to each profile, with its followers from Analytics</span>
                        </span>
                    </button>
                )}
            </div>
            {editing && <AccountSheet account={editing} access={access} onClose={() => setEditing(null)} />}
            {/* The month's form takes the panel's place; closing it comes back to the panel. */}
            {viewing && !metric && (
                <Modal open onClose={() => setViewing(null)} width={900} title={`${viewing.handle || project.name} on ${platformOf(viewing.platform).label}`}
                    footer={<><div style={{ flex: 1 }} /><Btn onClick={() => setViewing(null)}>Close</Btn></>}>
                    <PlatformNumbers id={viewing.platform} when="Month"
                        rows={metrics.filter((m) => m.platform === viewing.platform)
                            .sort((a, b) => b.period.localeCompare(a.period))
                            .map((m) => ({ ...m, when: monthLabel(m.period), engagement: engagementRate(m), source: m }))}
                        onAdd={access.edit ? () => setMetric(blankMonth(viewing.platform)) : null}
                        onEdit={access.edit ? setMetric : null} />
                </Modal>
            )}
            {metric && <MetricSheet metric={metric} access={access} onClose={() => setMetric(null)} />}
        </Panel>
    );
}

/** One account: its platform's mark, the handle, followers and the month's change, and a way to the profile. */
function AccountCard({ account, figures, month, onOpen, onEdit, onFigures }) {
    const t = useT();
    const p = platformOf(account.platform);
    const link = accountLink(account);
    const followers = figures?.now?.followers;
    const diff = change(followers, figures?.before?.followers);
    const rising = diff && !diff.startsWith('-');
    const name = account.handle || (link ? link.replace(/^https?:\/\/(www\.)?/i, '') : p.label);
    // The whole card opens the numbers; its own buttons and link keep their clicks.
    const onCard = (e) => { if (!e.target.closest('a, button')) onOpen(); };
    return (
        <div onClick={onCard} style={{
            cursor: 'pointer', minWidth: 0, borderRadius: 12, padding: 14, display: 'grid', gap: 14, alignContent: 'space-between',
            border: '1px solid ' + t.line,
            background: `linear-gradient(135deg, ${p.color}${t.isDark ? '2e' : '14'} 0%, ${t.card} 65%)`,
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <PlatformBadge id={account.platform} size={40} />
                <div style={{ flex: 1, minWidth: 0 }}>
                    <button type="button" onClick={onOpen} title={name} aria-label={`${name} on ${p.label}: numbers by month`} style={{
                        display: 'block', maxWidth: '100%', padding: 0, border: 0, background: 'none', font: 'inherit', textAlign: 'left', cursor: 'pointer',
                        fontSize: 14, fontWeight: 650, color: t.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>{name}</button>
                    <div style={{ fontSize: 11.5, color: t.faint }}>{p.label}</div>
                </div>
                {onEdit && (
                    <Btn size="sm" onClick={onEdit} aria-label={`Edit the ${p.label} account`} title="Edit"><Pencil size={12} /></Btn>
                )}
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                {followers != null ? (
                    <div>
                        <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: t.text, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>
                            {compact(followers)}
                        </div>
                        <div style={{ fontSize: 11.5, color: t.faint, marginTop: 3, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            Followers{month ? ` · ${monthLabel(month)}` : ''}
                            {diff && (
                                <span title="On the month before" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 600, color: rising ? t.up : t.down }}>
                                    {rising ? <TrendingUp size={12} aria-hidden="true" /> : <TrendingDown size={12} aria-hidden="true" />}{diff}
                                </span>
                            )}
                        </div>
                    </div>
                ) : onFigures ? (
                    <button type="button" onClick={onFigures} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: t.accent }}>
                        + Add followers
                    </button>
                ) : (
                    <div style={{ fontSize: 11.5, color: t.faint }}>Followers not tracked yet</div>
                )}
                {link && (
                    <a href={link} target="_blank" rel="noopener noreferrer" title={link} style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5, height: 28, padding: '0 10px', borderRadius: 8,
                        background: t.soft, color: t.softText, fontSize: 12, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap',
                    }}>
                        Visit Profile <ExternalLink size={12} aria-hidden="true" />
                        <span className="sr-only">(opens in a new tab)</span>
                    </a>
                )}
            </div>
        </div>
    );
}

/** 12,400 as 12.4K; under ten thousand in full. */
const compact = (n) => (Number(n) < 10000 ? count(n)
    : new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(n)));

function AccountSheet({ account, access, onClose }) {
    const toast = useToast();
    const isEdit = !!account.id;
    const [form, setForm] = useState({ platform: account.platform, handle: account.handle || '', url: account.url || '' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const built = accountLink({ platform: form.platform, handle: form.handle });

    const save = async () => {
        const handle = form.handle.trim();
        const typed = form.url.trim();
        const url = typed ? webLink(typed) : null;
        if (!handle && !typed) { setError('Add the handle or a link.'); return; }
        if (typed && !url) { setError('The link is not a web address. It should look like instagram.com/yourbrand.'); return; }
        setSaving(true); setError('');
        try {
            const data = { ...account, platform: form.platform, handle, url: url || '' };
            if (isEdit) await orgStore.updateItem('social_accounts', account.id, data);
            else await orgStore.addItem('social_accounts', data);
            toast(isEdit ? 'Account saved' : 'Account added', 'success');
            onClose();
        } catch (e) { setError(socialError(e)); } finally { setSaving(false); }
    };
    const remove = async () => {
        try { await orgStore.removeItem('social_accounts', account.id); toast('Account removed', 'success'); onClose(); } catch (e) { setError(socialError(e)); }
    };

    return (
        <Modal open onClose={onClose} title={isEdit ? 'Edit account' : 'Add account'} width={520}
            footer={<>
                {isEdit && access.remove && <ConfirmBtn label="Remove" title="Remove account" message={`Remove the ${platformOf(account.platform).label} account ${account.handle || ''} from this project?`} onConfirm={remove} />}
                <div style={{ flex: 1 }} />
                <Btn onClick={onClose}>Cancel</Btn>
                <Btn primary disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</Btn>
            </>}>
            <Grid min={200} gap={12}>
                <Field required label="Platform">
                    <Select value={form.platform} onChange={set('platform')}>
                        {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </Select>
                </Field>
                <Field label="Handle" hint={form.platform === 'whatsapp' ? 'The business number' : undefined}>
                    <Input value={form.handle} onChange={set('handle')} autoFocus={!isEdit}
                        placeholder={form.platform === 'whatsapp' ? '+91 98450 12345' : form.platform === 'linkedin' ? 'company/yourbrand' : '@yourbrand'} />
                </Field>
                <Field label="Link" wide hint={built && !form.url.trim() ? `Left empty, it opens ${built.replace(/^https:\/\//, '')}` : 'The profile’s web address, if the handle alone does not reach it'}>
                    <Input value={form.url} onChange={set('url')} inputMode="url" placeholder="https://" />
                </Field>
            </Grid>
            <FormError>{error}</FormError>
        </Modal>
    );
}

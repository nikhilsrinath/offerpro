import React, { useMemo, useState } from 'react';
import { ExternalLink, Pencil, Plus } from 'lucide-react';
import { Panel, Btn, Muted, Modal, Field, Input, Select, Grid, ConfirmBtn } from '../../ui/edge';
import { useT } from '../../ui/edgeUtils';
import { useToast } from '../../shared/Toast';
import { orgStore } from '../../../services/orgStore';
import { PLATFORMS, platformOf, count, latestFigures, accountLink, webLink, socialError } from './socialModel';
import { useProjectRows, useSocialAccess } from './socialHooks';
import { FormError } from './socialUi';

/* ══════════════════════════════════════════════════════════════════════════
   Social › Overview › Our Accounts: the brand's own profiles on each
   platform (0125), each opening in a new tab, with its latest followers
   from Analytics. Competitors keep their handles on their own page.
   ══════════════════════════════════════════════════════════════════════════ */

// The order the panel lists platforms in: as the platform list.
const RANK = Object.fromEntries(PLATFORMS.map((p, i) => [p.id, i]));

export default function SocialAccounts({ project }) {
    const t = useT();
    const accounts = useProjectRows('social_accounts', project.id);
    const metrics = useProjectRows('social_metrics', project.id);
    const access = useSocialAccess(project);
    const [editing, setEditing] = useState(null);

    const rows = useMemo(() => [...accounts].sort((a, b) =>
        (RANK[a.platform] ?? 99) - (RANK[b.platform] ?? 99) || String(a.created_at).localeCompare(String(b.created_at))), [accounts]);
    // Analytics keeps one set of figures a platform, so they belong to an
    // account only when it is the platform's one account.
    const followers = useMemo(() => {
        const per = Object.fromEntries(latestFigures(metrics).rows.map((r) => [r.platform, r.now?.followers]));
        const on = accounts.reduce((m, a) => ({ ...m, [a.platform]: (m[a.platform] || 0) + 1 }), {});
        return (a) => (on[a.platform] === 1 ? per[a.platform] : null);
    }, [accounts, metrics]);

    if (!rows.length && !access.edit) return null;

    return (
        <Panel title="Our Accounts" note={rows.length ? `${rows.length} on ${new Set(rows.map((a) => a.platform)).size} platform${new Set(rows.map((a) => a.platform)).size === 1 ? '' : 's'}` : undefined}>
            {rows.map((a, i) => {
                const p = platformOf(a.platform);
                const link = accountLink(a);
                const f = followers(a);
                return (
                    <div key={a.id} style={{
                        display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px', fontSize: 12.5, minWidth: 0,
                        borderTop: i ? '1px solid ' + t.line : 'none',
                    }}>
                        <span style={{ width: 130, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6, color: t.dim, whiteSpace: 'nowrap' }}>
                            <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: p.color, flexShrink: 0 }} />
                            {p.label}
                        </span>
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {link ? (
                                <a href={link} target="_blank" rel="noopener noreferrer"
                                    style={{ color: t.text, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5, maxWidth: '100%' }}
                                    title={link}>
                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.handle || link.replace(/^https?:\/\/(www\.)?/i, '')}</span>
                                    <ExternalLink size={12} aria-hidden="true" style={{ flexShrink: 0, color: t.faint }} />
                                    <span className="sr-only">(opens in a new tab)</span>
                                </a>
                            ) : a.handle}
                        </span>
                        {f != null && <Muted>{count(f)} followers</Muted>}
                        {access.edit && (
                            <Btn size="sm" onClick={() => setEditing(a)} aria-label={`Edit the ${p.label} account`} title="Edit">
                                <Pencil size={12} />
                            </Btn>
                        )}
                    </div>
                );
            })}
            {access.edit && (
                <div style={{ padding: '9px 14px', borderTop: rows.length ? '1px solid ' + t.line : 'none' }}>
                    <Btn size="sm" onClick={() => setEditing({ project_id: project.id, platform: 'instagram', handle: '', url: '' })}>
                        <Plus size={12} /> {rows.length ? 'Add an account' : 'Add the brand’s social media accounts'}
                    </Btn>
                </div>
            )}
            {editing && <AccountSheet account={editing} access={access} onClose={() => setEditing(null)} />}
        </Panel>
    );
}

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

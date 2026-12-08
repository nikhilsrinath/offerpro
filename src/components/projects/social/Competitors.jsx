import React, { useMemo, useState } from 'react';
import { Swords, ExternalLink } from 'lucide-react';
import {
    Panel, Btn, Table, Td, Tr, Empty, Muted, Modal, Field, Input, Textarea, Grid, ConfirmBtn, TableTitle,
} from '../../ui/edge';
import { useT } from '../../ui/edgeUtils';
import { fmtDate } from '../../financial/financeHooks';
import { useToast } from '../../shared/Toast';
import { orgStore } from '../../../services/orgStore';
import { countOf } from '../../../utils/plural';
import { PLATFORMS, platformOf, count, dayKey, latestSnapshot, accountLink, webLink, socialError } from './socialModel';
import { useProjectRows, useSocialAccess } from './socialHooks';
import { Gap, FormError, PlatformBadge, PlatformNumbers } from './socialUi';

/* ══════════════════════════════════════════════════════════════════════════
   Social › Competitors: who the project watches. The table says who they
   are; a click opens the profile, with where they post, their numbers over
   time (a table per platform) and what they do well and badly. The platforms
   share little about other accounts, so the numbers are noted by hand from
   their public profiles (or a tool such as Semrush).
   ══════════════════════════════════════════════════════════════════════════ */

const HANDLE_PLATFORMS = ['instagram', 'facebook', 'linkedin', 'x', 'youtube'];
const bare = (url) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

export default function Competitors({ project }) {
    const t = useT();
    const competitors = useProjectRows('social_competitors', project.id);
    const access = useSocialAccess(project);
    const [viewingId, setViewingId] = useState(null);
    const [editing, setEditing] = useState(null);
    // The numbers being added or edited: { competitor, platform, snapshot? }.
    const [numbers, setNumbers] = useState(null);

    const rows = useMemo(() => [...competitors].sort((a, b) => a.name.localeCompare(b.name)), [competitors]);
    const viewing = rows.find((c) => c.id === viewingId);
    const blank = () => ({ project_id: project.id, handles: {}, snapshots: [] });

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, minWidth: 0 }}>
            {rows.length === 0 ? (
                <Panel>
                    <Empty icon={Swords} action={access.edit && <Btn primary onClick={() => setEditing(blank())}>Add the first competitor</Btn>}>
                        No competitors yet. Add the companies you measure yourself against, and note their followers and activity from time to time.
                    </Empty>
                </Panel>
            ) : (
                <Table lead={<TableTitle>{countOf(rows.length, 'competitor')}</TableTitle>}
                    actions={access.edit && <Btn primary onClick={() => setEditing(blank())}>Add competitor</Btn>}
                    cols={[
                        { key: 'name', label: 'Name' }, { key: 'site', label: 'Website' },
                        { key: 'about', label: 'Description' }, { key: 'x', label: '', align: 'right' },
                    ]}>
                    {rows.map((c) => (
                        <Tr key={c.id} onClick={() => setViewingId(c.id)} label={`Open ${c.name}`}>
                            <Td><strong style={{ fontWeight: 600 }}>{c.name}</strong></Td>
                            <Td><div style={{ minWidth: 130 }}><SiteLink url={c.website} /></div></Td>
                            <Td muted width="50%">
                                {c.notes ? (
                                    <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minWidth: 180 }}>{c.notes}</span>
                                ) : '-'}
                            </Td>
                            <Td align="right">
                                {access.edit && <Btn size="sm" onClick={(e) => { e.stopPropagation(); setEditing(c); }}>Edit</Btn>}
                            </Td>
                        </Tr>
                    ))}
                </Table>
            )}
            {rows.some((c) => c.strengths || c.weaknesses) && (
                <Panel title="What they do well and badly">
                    <div style={{ display: 'grid', gap: 12, padding: 14, gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
                        {rows.filter((c) => c.strengths || c.weaknesses).map((c) => (
                            <div key={c.id} style={{ border: '1px solid ' + t.line, borderRadius: 10, padding: 12, minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>{c.name}</div>
                                {c.strengths && <Note t={t} label="Strengths" text={c.strengths} />}
                                {c.weaknesses && <Note t={t} label="Weaknesses" text={c.weaknesses} />}
                            </div>
                        ))}
                    </div>
                </Panel>
            )}
            {/* A form takes the profile's place; closing it comes back to the profile. */}
            {viewing && !editing && !numbers && (
                <CompetitorProfile competitor={viewing} onClose={() => setViewingId(null)}
                    onEdit={access.edit ? () => setEditing(viewing) : null}
                    onNumbers={access.edit ? (platform, snapshot) => setNumbers({ competitor: viewing, platform, snapshot }) : null} />
            )}
            {editing && <CompetitorSheet competitor={editing} access={access} onClose={() => setEditing(null)} />}
            {numbers && <SnapshotSheet {...numbers} onClose={() => setNumbers(null)} />}
        </div>
    );
}

/** A website as a link to a new tab; plain text when it is not a web address. */
function SiteLink({ url }) {
    const t = useT();
    const link = webLink(url);
    if (!link) return url || '-';
    return (
        <a href={link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={{ color: t.accent, overflowWrap: 'anywhere' }}>
            {bare(link)}
        </a>
    );
}

function Note({ t, label, text }) {
    return (
        <div style={{ marginBottom: 6 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: t.faint, marginBottom: 2 }}>{label}</div>
            <div style={{ fontSize: 12.5, color: t.dim, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</div>
        </div>
    );
}

/** One competitor in full: who they are, links to their profiles, and each platform's numbers by date. */
function CompetitorProfile({ competitor, onClose, onEdit, onNumbers }) {
    const t = useT();
    const { handles, snapshots } = competitor;
    const accounts = PLATFORMS.filter((p) => handles?.[p.id]).map((p) => ({
        ...p, name: bare(handles[p.id]), link: accountLink({ platform: p.id, handle: handles[p.id] }),
        followers: latestSnapshot({ snapshots: snapshots.filter((s) => s.followers != null) }, p.id)?.followers,
    }));
    const tracked = PLATFORMS.filter((p) => handles?.[p.id] || snapshots.some((s) => s.platform === p.id));
    const gap = { marginTop: 14, marginBottom: 18 };

    return (
        <Modal open onClose={onClose} title={competitor.name} width={900}
            note={competitor.website && <SiteLink url={competitor.website} />}
            footer={<>
                <div style={{ flex: 1 }} />
                <Btn onClick={onClose}>Close</Btn>
                {onEdit && <Btn primary onClick={onEdit}>Edit</Btn>}
            </>}>
            {competitor.notes && (
                <div style={{ ...gap, fontSize: 13, lineHeight: 1.55, color: t.text, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{competitor.notes}</div>
            )}
            <h3 className="form-section">Social Media</h3>
            {accounts.length === 0 ? <div style={gap}><Muted>No social media accounts added yet. Add them with Edit.</Muted></div> : (
                <div style={{ ...gap, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))' }}>
                    {accounts.map((a) => {
                        const Box = a.link ? 'a' : 'div';
                        return (
                            <Box key={a.id} {...(a.link && { href: a.link, target: '_blank', rel: 'noopener noreferrer', title: a.link })} style={{
                                display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, padding: 10, borderRadius: 10,
                                border: '1px solid ' + t.line, color: t.text, textDecoration: 'none',
                            }}>
                                <PlatformBadge id={a.id} size={32} />
                                <span style={{ flex: 1, minWidth: 0 }}>
                                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>{a.label}</span>
                                    <span style={{ display: 'block', fontSize: 12, color: t.dim, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
                                    {a.followers != null && (
                                        <span style={{ display: 'block', marginTop: 2, fontSize: 13, fontWeight: 600 }}>{countOf(count(a.followers), 'follower')}</span>
                                    )}
                                </span>
                                {a.link && <ExternalLink size={14} color={t.faint} aria-hidden="true" />}
                                {a.link && <span className="sr-only">(opens in a new tab)</span>}
                            </Box>
                        );
                    })}
                </div>
            )}
            {tracked.length > 0 && <h3 className="form-section">Numbers By Date</h3>}
            {tracked.map((p) => (
                <div key={p.id} style={gap}>
                    <PlatformNumbers id={p.id} when="Date"
                        rows={snapshots.filter((s) => s.platform === p.id)
                            .sort((a, b) => String(b.date).localeCompare(String(a.date)))
                            .map((s) => ({ ...s, when: fmtDate(s.date), source: s }))}
                        onAdd={onNumbers && (() => onNumbers(p.id))}
                        onEdit={onNumbers && ((s) => onNumbers(p.id, s))} />
                </div>
            ))}
            {(competitor.strengths || competitor.weaknesses) && (
                <>
                    <h3 className="form-section">What They Do Well And Badly</h3>
                    <div style={gap}>
                        {competitor.strengths && <Note t={t} label="Strengths" text={competitor.strengths} />}
                        {competitor.weaknesses && <Note t={t} label="Weaknesses" text={competitor.weaknesses} />}
                    </div>
                </>
            )}
        </Modal>
    );
}

function CompetitorSheet({ competitor, access, onClose }) {
    const toast = useToast();
    const isEdit = !!competitor.id;
    const [form, setForm] = useState({
        name: competitor.name || '', website: competitor.website || '', handles: { ...(competitor.handles || {}) },
        strengths: competitor.strengths || '', weaknesses: competitor.weaknesses || '', notes: competitor.notes || '',
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));
    const setHandle = (p) => (e) => setForm((f) => ({ ...f, handles: { ...f.handles, [p]: e.target.value } }));

    const save = async () => {
        if (!form.name.trim()) { setError('Give the competitor a name.'); return; }
        const handles = Object.fromEntries(Object.entries(form.handles).map(([k, v]) => [k, String(v || '').trim()]).filter(([, v]) => v));
        const data = { ...competitor, ...form, name: form.name.trim(), handles };
        setSaving(true); setError('');
        try {
            if (isEdit) await orgStore.updateItem('social_competitors', competitor.id, data);
            else await orgStore.addItem('social_competitors', data);
            toast(isEdit ? 'Competitor saved' : 'Competitor added', 'success');
            onClose();
        } catch (e) { setError(socialError(e)); } finally { setSaving(false); }
    };
    const remove = async () => {
        try { await orgStore.removeItem('social_competitors', competitor.id); toast('Competitor deleted', 'success'); onClose(); } catch (e) { setError(socialError(e)); }
    };

    return (
        <Modal open onClose={onClose} title={isEdit ? 'Edit competitor' : 'Add competitor'} width={600}
            footer={<>
                {isEdit && access.remove && <ConfirmBtn label="Delete" title="Delete competitor" message={`Delete “${competitor.name}” and the numbers noted for it? This cannot be undone.`} onConfirm={remove} />}
                <div style={{ flex: 1 }} />
                <Btn onClick={onClose}>Cancel</Btn>
                <Btn primary disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</Btn>
            </>}>
            <Grid min={190} gap={12}>
                <Field required label="Name"><Input value={form.name} onChange={set('name')} autoFocus={!isEdit} /></Field>
                <Field label="Website"><Input value={form.website} onChange={set('website')} placeholder="https://" /></Field>
            </Grid>
            <Gap />
            <Grid min={170} gap={12}>
                {HANDLE_PLATFORMS.map((p) => (
                    <Field key={p} label={platformOf(p).label}><Input value={form.handles[p] || ''} onChange={setHandle(p)} placeholder="@handle or link" /></Field>
                ))}
            </Grid>
            <Gap />
            <Field label="Strengths"><Textarea rows={2} value={form.strengths} onChange={set('strengths')} placeholder="What their content does well" /></Field>
            <Gap />
            <Field label="Weaknesses"><Textarea rows={2} value={form.weaknesses} onChange={set('weaknesses')} placeholder="Gaps you can use" /></Field>
            <Gap />
            <Field label="Description about the company"><Textarea rows={3} value={form.notes} onChange={set('notes')} placeholder="What they do, and for whom" /></Field>
            <FormError>{error}</FormError>
        </Modal>
    );
}

/** A competitor's numbers on one platform on one day: new, or (`snapshot`) already noted. */
function SnapshotSheet({ competitor, platform, snapshot, onClose }) {
    const toast = useToast();
    const text = (v) => (v == null ? '' : String(v));
    const [form, setForm] = useState({
        date: snapshot?.date || dayKey(new Date()),
        followers: text(snapshot?.followers), posts: text(snapshot?.posts), engagement: text(snapshot?.engagement),
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const others = competitor.snapshots.filter((s) => s !== snapshot);

    const write = async (snapshots, done) => {
        setSaving(true); setError('');
        try {
            await orgStore.updateItem('social_competitors', competitor.id, { snapshots });
            toast(done, 'success');
            onClose();
        } catch (e) { setError(socialError(e)); } finally { setSaving(false); }
    };
    const save = () => {
        if (!form.date) { setError('Pick the date.'); return; }
        if (form.followers === '' && form.posts === '' && form.engagement === '') { setError('Note at least one number.'); return; }
        if (['followers', 'posts', 'engagement'].some((k) => form[k] !== '' && !(Number(form[k]) >= 0))) { setError('Numbers cannot be negative.'); return; }
        if (others.some((s) => s.platform === platform && s.date === form.date)) { setError('There are already numbers for that date. Edit that row instead.'); return; }
        const n = (v) => (v === '' ? null : Number(v));
        write([...others, { date: form.date, platform, followers: n(form.followers), posts: n(form.posts), engagement: n(form.engagement) }], 'Numbers saved');
    };

    return (
        <Modal open onClose={onClose} title={`${competitor.name} on ${platformOf(platform).label}`} width={480}
            footer={<>
                {snapshot && <ConfirmBtn label="Delete" title="Delete numbers" message={`Delete the numbers for ${fmtDate(snapshot.date)}? This cannot be undone.`} onConfirm={() => write(others, 'Numbers deleted')} />}
                <div style={{ flex: 1 }} />
                <Btn onClick={onClose}>Cancel</Btn>
                <Btn primary disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</Btn>
            </>}>
            <Grid min={170} gap={12}>
                <Field required label="Date"><Input type="date" value={form.date} onChange={set('date')} /></Field>
                <Field label="Followers"><Input type="number" min="0" step="1" value={form.followers} onChange={set('followers')} autoFocus /></Field>
                <Field label="Posts in the last month"><Input type="number" min="0" step="1" value={form.posts} onChange={set('posts')} /></Field>
                <Field label="Engagement rate (%)" hint="Average of their recent posts"><Input type="number" min="0" step="0.01" value={form.engagement} onChange={set('engagement')} /></Field>
            </Grid>
            <FormError>{error}</FormError>
        </Modal>
    );
}

import React, { useMemo, useState } from 'react';
import { MapPin, FolderKanban, FileText, Edit3, Eye, Plus, Search as SearchIcon, Building2, SearchX } from 'lucide-react';
import {
    Panel, Row, Btn, Seg, Select, Field, Empty, Modal, ConfirmBtn, Muted, RowMenu, Table, Tr, Td,
} from '../../ui/edge';
import useRememberedState from '../../../hooks/useRememberedState';
import { useOrg } from '../../../context/OrgContext';
import { CustomerDetail } from '../../Customers';
import { useT, fmtDate } from '../../ui/edgeUtils';
import { useToast } from '../../shared/Toast';
import { orgStore } from '../../../services/orgStore';
import { updateProject, canEditProjects } from '../../../services/projectService';
import { fileError } from '../../../services/projectFiles';
import { useProjectClients, useSetup, CLIENT_STATUSES, clientActive } from './partyData';
import { SetupGate, Badge, Logo, Detail } from './partyUi';
import ClientFormDialog from '../../shared/ClientFormDialog';

/* ══════════════════════════════════════════════════════════════════════════
   Client Management › Client Directory, who the project is for.

   The project's own client (set on the project) is always here; more can be
   added. A client is the company's client record, so an edit here is seen
   everywhere the client appears. Taking a client off the project leaves the
   client itself alone.
   ══════════════════════════════════════════════════════════════════════════ */

const SORTS = [
    { id: 'name', label: 'Name' },
    { id: 'since', label: 'Client since' },
    { id: 'industry', label: 'Industry' },
];
// The list's columns; Columns (beside Add Client) shows or hides the ones not always there.
const LIST_COLS = [
    { key: 'sn', label: 'S.No', width: 56, always: true },
    { key: 'client', label: 'Client', always: true },
    { key: 'contact', label: 'Contact' },
    { key: 'email', label: 'Email', def: false },
    { key: 'phone', label: 'Phone', def: false },
    { key: 'address', label: 'Address', def: false },
    { key: 'industry', label: 'Industry' },
    { key: 'gstin', label: 'GSTIN' },
    { key: 'since', label: 'Client Since', def: false },
    { key: 'status', label: 'Status' },
    { key: 'act', label: '', width: 48, align: 'right', always: true },
];
const ACTIVE = '#10b981';
const INACTIVE = '#94a3b8';

export default function ClientDirectory({ project, onOpen }) {
    const setup = useSetup('project_clients', ['project_clients', 'customers']);
    const { clients, links, primaryId, all } = useProjectClients(project);
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('all');
    const [industry, setIndustry] = useState('');
    const [sort, setSort] = useState('name');
    // List (the default) or Grid; kept while moving between pages.
    const [view, setView] = useRememberedState('project-clients.view', 'list');
    // Where the table's Columns button is drawn: the toolbar, beside Add Client.
    const [colSlot, setColSlot] = useState(null);
    const [open, setOpen] = useState(null);       // client id
    const [editing, setEditing] = useState(null); // client | {} for new
    const [adding, setAdding] = useState(false);
    const [history, setHistory] = useState(null); // client whose invoice history is open
    const { activeOrg } = useOrg();

    const canCreate = orgStore.can('clients', 'create');
    const canEdit = orgStore.can('clients', 'edit');
    const canRemove = orgStore.can('clients', 'delete') || orgStore.can('clients', 'edit');

    const industries = useMemo(() => [...new Set(clients.map((c) => c.industry).filter(Boolean))].sort(), [clients]);
    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        const primaryOf = (c) => (c.contacts || []).find((x) => x.primary);
        return clients.filter((c) => {
            if (status === 'active' && !clientActive(c)) return false;
            if (status === 'inactive' && clientActive(c)) return false;
            if (industry && c.industry !== industry) return false;
            if (!q) return true;
            return [c.name, c.email, c.phone, c.industry, c.gstin, c.person_name, primaryOf(c)?.name,
                ...(c.contacts || []).map((x) => x.email)].some((v) => String(v || '').toLowerCase().includes(q));
        }).sort({
            name: (a, b) => String(a.name).localeCompare(String(b.name)),
            since: (a, b) => String(a.client_since || '9999').localeCompare(String(b.client_since || '9999')),
            industry: (a, b) => String(a.industry || '~').localeCompare(String(b.industry || '~')) || String(a.name).localeCompare(String(b.name)),
        }[sort]);
    }, [clients, query, status, industry, sort]);

    const current = clients.find((c) => c.id === open) || null;
    const filtered = !!(query || industry || status !== 'all');

    return (
        <SetupGate setup={setup} what="the client directory">
            {history ? (
                <CustomerDetail customer={{ id: history.id, clientName: history.name }} orgId={activeOrg?.id}
                    backLabel="Client Directory" onBack={() => setHistory(null)}
                    onEdit={canEdit ? () => setEditing(history) : undefined} />
            ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* The same toolbar as Clients › Client Directory. */}
                <div className="prod-toolbar" style={{ marginBottom: 0 }}>
                    <div className="prod-search">
                        <SearchIcon size={14} />
                        <input aria-label="Search clients" type="text" placeholder="Search by name, email, or GST..."
                            value={query} onChange={(e) => setQuery(e.target.value)} />
                    </div>
                    <Seg size="sm" value={status} onChange={setStatus} label="Status" options={[
                        { id: 'all', label: 'All' }, { id: 'active', label: 'Active' }, { id: 'inactive', label: 'Inactive' },
                    ]} />
                    {industries.length > 0 && (
                        <Select aria-label="Filter by industry" value={industry} onChange={(e) => setIndustry(e.target.value)} style={{ width: 160 }}>
                            <option value="">Every industry</option>
                            {industries.map((i) => <option key={i} value={i}>{i}</option>)}
                        </Select>
                    )}
                    <Select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)} style={{ width: 160 }}>
                        {SORTS.map((x) => <option key={x.id} value={x.id}>Sort: {x.label}</option>)}
                    </Select>
                    <Seg size="sm" value={view} onChange={setView} label="View" options={[
                        { id: 'list', label: 'List' }, { id: 'grid', label: 'Grid' },
                    ]} />
                    {/* The table's Columns button lands here, beside Add Client (as on Clients › Client Directory). */}
                    <span ref={setColSlot} style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center' }} />
                    {canCreate && (
                        <button type="button" onClick={() => setAdding(true)} className="prod-add-btn" style={{ marginLeft: 0 }}>
                            <Plus size={15} /> Add Client
                        </button>
                    )}
                </div>

                {clients.length === 0 ? (
                    <Panel>
                        <Empty icon={Building2} action={canCreate && <Btn primary onClick={() => setAdding(true)}>Add the client</Btn>}>
                            No client on this project yet. Add the company it is for, and its contacts, communications and payments are kept here.
                        </Empty>
                    </Panel>
                ) : shown.length === 0 ? (
                    <Panel>
                        <Empty icon={SearchX} action={filtered && <Btn onClick={() => { setQuery(''); setIndustry(''); setStatus('all'); }}>Clear filters</Btn>}>
                            No client matches these filters.
                        </Empty>
                    </Panel>
                ) : (
                    <>
                        {view === 'list' ? (
                            <Table id="project-clients" pickerIn={colSlot} cols={LIST_COLS}>
                                {(show) => shown.map((c, i) => (
                                    <ClientRow key={c.id} client={c} index={i} canEdit={canEdit} show={show}
                                        onOpen={() => setOpen(c.id)} onEdit={() => setEditing(c)} onHistory={() => setHistory(c)} />
                                ))}
                            </Table>
                        ) : (
                        <div className="customers-grid">
                            {shown.map((c) => (
                                <ClientCard key={c.id} client={c} project={project} canEdit={canEdit}
                                    onOpen={() => setOpen(c.id)} onEdit={() => setEditing(c)} onHistory={() => setHistory(c)} />
                            ))}
                        </div>
                        )}
                        <div style={{ textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                            Showing {shown.length} of {clients.length} client{clients.length !== 1 ? 's' : ''}
                        </div>
                    </>
                )}
            </div>
            )}

            {current && (
                <ClientSheet client={current} project={project} primary={current.id === primaryId}
                    link={links.find((l) => l.client_id === current.id)} canEdit={canEdit} canRemove={canRemove}
                    onEdit={() => setEditing(current)} onClose={() => setOpen(null)} onOpen={onOpen} />
            )}
            {editing && <ClientFormDialog client={editing.id ? editing : null} project={project} onClose={() => setEditing(null)} />}
            {adding && (
                <AddClient project={project} all={all} linked={new Set(clients.map((c) => c.id))}
                    onNew={() => { setAdding(false); setEditing({}); }} onClose={() => setAdding(false)} />
            )}
        </SetupGate>
    );
}

function ClientCard({ client: c, project, canEdit, onOpen, onEdit, onHistory }) {
    const contact = (c.contacts || []).find((x) => x.primary);
    const person = contact?.name || c.person_name;
    const row = { display: 'flex', alignItems: 'flex-start', gap: '0.5rem' };
    return (
        <div className="customer-card" onClick={onOpen} style={{ cursor: 'pointer' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h4 title={c.name} style={{ fontSize: '0.9375rem', fontWeight: 700, margin: 0, lineHeight: 1.35, overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflowWrap: 'break-word' }}>
                        {c.name}
                    </h4>
                    {person && person !== c.name && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.15rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{person}</div>
                    )}
                </div>
                <span onClick={(e) => e.stopPropagation()} style={{ flexShrink: 0 }}>
                    <RowMenu label={`Actions for ${c.name}`} items={[
                        { label: 'Open', icon: Eye, onClick: onOpen },
                        canEdit && { label: 'Edit', icon: Edit3, onClick: onEdit },
                    ]} />
                </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                {c.address && (
                    <div style={row}>
                        <MapPin size={12} style={{ flexShrink: 0, opacity: 0.5, marginTop: 2 }} />
                        <span style={{ lineHeight: 1.4 }}>{c.address}</span>
                    </div>
                )}
                <div style={{ ...row, alignItems: 'center' }}>
                    <FolderKanban size={12} style={{ flexShrink: 0, opacity: 0.5 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {[project.code, project.name].filter(Boolean).join(' · ')}
                    </span>
                </div>
            </div>
            <button type="button" onClick={(e) => { e.stopPropagation(); onHistory(); }}
                aria-label={`View invoice history for ${c.name}`}
                style={{ width: '100%', marginTop: '0.75rem', paddingTop: '0.625rem', minHeight: 28, border: 'none', borderTop: '1px solid var(--border-subtle)', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.73rem', fontWeight: 500, color: 'var(--text-secondary)', textAlign: 'left' }}>
                <FileText aria-hidden="true" size={11} /> View Invoice History
            </button>
        </div>
    );
}

function ClientRow({ client: c, index, canEdit, show, onOpen, onEdit, onHistory }) {
    const t = useT();
    const contact = (c.contacts || []).find((x) => x.primary);
    const person = contact?.name || c.person_name;
    const reach = contact ? (contact.email || contact.phone) : (c.email || c.phone);
    const clip = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
    const dash = <span style={{ color: t.ghost }}>-</span>;
    return (
        <Tr onClick={onOpen} label={`Open ${c.name}`}>
            {show('sn') && <Td muted nowrap>{index + 1}</Td>}
            {show('client') && <Td>
                {/* No upper width: the column takes the room the row has, so a
                    long name shows whole; on a narrow screen it still clips, with the full name on hover. */}
                <Row gap={10} style={{ minWidth: 200 }}>
                    <Logo path={c.logo_path} name={c.name} size={30} />
                    <span style={{ minWidth: 0, flex: 1 }}>
                        <span title={c.name} style={{ ...clip, fontSize: 13, fontWeight: 500 }}>{c.name}</span>
                    </span>
                </Row>
            </Td>}
            {show('contact') && (
                <Td muted>
                    <span style={{ ...clip, maxWidth: 240 }}>{person || reach || dash}</span>
                    {person && reach && <span style={{ ...clip, maxWidth: 240, fontSize: 11.5, color: t.faint }}>{reach}</span>}
                </Td>
            )}
            {show('email') && <Td muted nowrap>{contact?.email || c.email || dash}</Td>}
            {show('phone') && <Td muted nowrap>{contact?.phone || c.phone || dash}</Td>}
            {show('address') && <Td muted><span style={{ ...clip, maxWidth: 280 }} title={c.address || undefined}>{c.address || dash}</span></Td>}
            {show('industry') && <Td muted nowrap>{c.industry || dash}</Td>}
            {show('gstin') && <Td muted nowrap>{c.gstin ? <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{c.gstin}</span> : dash}</Td>}
            {show('since') && <Td muted nowrap>{c.client_since ? fmtDate(c.client_since) : dash}</Td>}
            {show('status') && (
                <Td nowrap>
                    <Badge color={clientActive(c) ? ACTIVE : INACTIVE}>{CLIENT_STATUSES.find((s) => s.id === c.status)?.label || c.status || 'Active'}</Badge>
                </Td>
            )}
            {show('act') && <Td align="right">
                <span onClick={(e) => e.stopPropagation()} style={{ display: 'inline-flex' }}>
                    <RowMenu label={`Actions for ${c.name}`} items={[
                        { label: 'Open', icon: Eye, onClick: onOpen },
                        { label: 'View Invoice History', icon: FileText, onClick: onHistory },
                        canEdit && { label: 'Edit', icon: Edit3, onClick: onEdit },
                    ]} />
                </span>
            </Td>}
        </Tr>
    );
}

function ClientSheet({ client: c, project, primary, link, canEdit, canRemove, onEdit, onClose, onOpen }) {
    const t = useT();
    const toast = useToast();
    const contacts = c.contacts || [];
    const removable = canRemove && (!primary || canEditProjects());

    const remove = async () => {
        try {
            if (primary) await updateProject(project.id, { client_id: null });
            if (link) await orgStore.removeItem('project_clients', link.id);
            toast(`${c.name} taken off the project`, 'success');
            onClose();
        } catch (e) { toast(fileError(e), 'error'); }
    };

    return (
        <Modal open onClose={onClose} width={680} title={c.name}
            note={[c.industry, primary ? 'the project’s client' : null].filter(Boolean).join(' · ') || undefined}
            footer={<>
                {removable && (
                    <ConfirmBtn label="Remove from project" title={`Remove ${c.name} from this project?`}
                        message={`${c.name} stays in your clients, with its invoices and history. It is only taken off this project${primary ? ', and the project will have no client set' : ''}.`}
                        onConfirm={remove} />
                )}
                <div style={{ flex: 1 }} />
                {canEdit && <Btn onClick={onEdit}>Edit</Btn>}
                <Btn primary onClick={onClose}>Done</Btn>
            </>}>
            <Row gap={12} style={{ marginBottom: 12 }}>
                <Logo path={c.logo_path} name={c.name} size={52} />
                <div style={{ minWidth: 0 }}>
                    <Badge color={clientActive(c) ? ACTIVE : INACTIVE}>{CLIENT_STATUSES.find((s) => s.id === c.status)?.label || c.status}</Badge>
                    {c.client_since && <div style={{ fontSize: 12, color: t.faint, marginTop: 4 }}>Client since {fmtDate(c.client_since)}</div>}
                </div>
            </Row>
            <Row gap={6} wrap style={{ marginBottom: 12 }}>
                {onOpen && <Btn size="sm" onClick={() => { onClose(); onOpen('comms', { client: c.id }); }}>Communications</Btn>}
                {onOpen && orgStore.can('payments', 'view') && orgStore.can('project_financials', 'view') && (
                    <Btn size="sm" onClick={() => { onClose(); onOpen('payments'); }}>Payments</Btn>
                )}
                {c.website && (
                    <a href={/^https?:/i.test(c.website) ? c.website : `https://${c.website}`} target="_blank" rel="noreferrer noopener"
                        className="edge-btn" style={{ fontSize: 12, color: t.text, border: '1px solid ' + t.line, borderRadius: 7, padding: '4px 9px', textDecoration: 'none' }}>
                        Website ↗
                    </a>
                )}
            </Row>

            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
                <section aria-label="Profile">
                    <Detail label="Primary contact">{c.person_name}</Detail>
                    <Detail label="Designation">{c.contact_designation}</Detail>
                    <Detail label="Email">{c.email && <a href={`mailto:${c.email}`} style={{ color: t.text }}>{c.email}</a>}</Detail>
                    <Detail label="Phone">{c.phone && <a href={`tel:${c.phone}`} style={{ color: t.text }}>{c.phone}</a>}</Detail>
                    <Detail label="Alternate contact">{c.alt_contact}</Detail>
                    <Detail label="Billing address"><span style={{ whiteSpace: 'pre-wrap' }}>{c.address}</span></Detail>
                    <Detail label="GST / Tax ID">{c.gstin}</Detail>
                    <Detail label="Website">{c.website}</Detail>
                </section>
                <section aria-label="Contact persons">
                    <div style={{ fontSize: 10.5, letterSpacing: 0, color: t.faint, marginBottom: 6 }}>Contact Persons</div>
                    {contacts.length === 0 ? <Muted>None added yet.</Muted> : (
                        <div style={{ display: 'grid', gap: 8 }}>
                            {contacts.map((x, i) => (
                                <div key={i} style={{ border: '1px solid ' + t.line, borderRadius: 8, padding: '8px 10px' }}>
                                    <Row gap={8}>
                                        <span style={{ fontSize: 13, color: t.text, flex: 1 }}>{x.name}</span>
                                        {x.primary && <span style={{ fontSize: 10.5, color: t.faint, letterSpacing: 0 }}>Primary</span>}
                                    </Row>
                                    {x.role && <div style={{ fontSize: 11.5, color: t.faint }}>{x.role}</div>}
                                    <div style={{ fontSize: 12, color: t.dim, marginTop: 2, overflowWrap: 'anywhere' }}>
                                        {[x.email, x.phone].filter(Boolean).join(' · ') || '-'}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </div>
        </Modal>
    );
}

// A centred, dashed tile with a plus: the way to create a party that is not
// in the directory yet.
function NewPartyTile({ title, note, onClick }) {
    const t = useT();
    const [hover, setHover] = useState(false);
    return (
        <button type="button" onClick={onClick}
            onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
            onFocus={() => setHover(true)} onBlur={() => setHover(false)}
            style={{
                width: '100%', maxWidth: 340, padding: '28px 24px', borderRadius: 12, cursor: 'pointer',
                border: `1.5px dashed ${hover ? t.teal : t.lineStrong}`,
                background: hover ? t.tealSoft : 'transparent',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
                fontFamily: 'inherit', color: t.text, textAlign: 'center', outline: 'none',
                transition: 'border-color .15s, background .15s',
            }}>
            <span style={{
                width: 44, height: 44, borderRadius: '50%', display: 'grid', placeItems: 'center',
                background: t.teal, color: t.onTeal,
                transform: hover ? 'scale(1.06)' : 'none', transition: 'transform .15s',
            }}>
                <Plus size={22} strokeWidth={2.25} />
            </span>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
            <span style={{ fontSize: 12.5, color: t.dim, lineHeight: 1.5, maxWidth: 260 }}>{note}</span>
        </button>
    );
}

function AddClient({ project, all, linked, onNew, onClose }) {
    const t = useT();
    const toast = useToast();
    const [id, setId] = useState('');
    const [busy, setBusy] = useState(false);
    const choices = all.filter((c) => !linked.has(c.id) && c.status !== 'archived')
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const link = async () => {
        setBusy(true);
        try {
            // A project with no client of its own takes the first one as its client.
            if (!project.client_id && canEditProjects()) await updateProject(project.id, { client_id: id });
            else await orgStore.addItem('project_clients', { project_id: project.id, client_id: id });
            toast('Client added to the project', 'success');
            onClose();
        } catch (e) { toast(fileError(e), 'error'); } finally { setBusy(false); }
    };
    return (
        <Modal open onClose={onClose} title="Add a client" width={480}
            footer={<>
                <div style={{ flex: 1 }} />
                <Btn onClick={onClose}>Cancel</Btn>
                {choices.length > 0 && (
                    <Btn primary disabled={!id || busy} onClick={link}>{busy ? 'Adding…' : 'Add to project'}</Btn>
                )}
            </>}>
            {/* Picker on top; the rest of the panel is the "new client" call to
                action, centred so it reads as the other way in, not an afterthought. */}
            <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
                {choices.length > 0 && (
                    <Field required label="An existing client">
                        <Select value={id} onChange={(e) => setId(e.target.value)} autoFocus>
                            <option value="">Choose…</option>
                            {choices.map((c) => <option key={c.id} value={c.id}>{c.name}{c.email ? ` · ${c.email}` : ''}</option>)}
                        </Select>
                    </Field>
                )}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: '24px 0' }}>
                    {choices.length > 0 && (
                        <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', maxWidth: 340, color: t.faint, fontSize: 12 }}>
                            <span style={{ flex: 1, height: 1, background: t.line }} />
                            or
                            <span style={{ flex: 1, height: 1, background: t.line }} />
                        </div>
                    )}
                    <NewPartyTile
                        title="Create a New Client"
                        note={choices.length > 0
                            ? 'Not in your directory yet? Add their details and they join this project.'
                            : 'Every client is already on this project. Add a new one to the directory and this project.'}
                        onClick={onNew} />
                </div>
            </div>
        </Modal>
    );
}

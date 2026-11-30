import React, { useEffect, useMemo, useState } from 'react';
import useRememberedState from '../../hooks/useRememberedState';
import { useNavigate } from 'react-router-dom';
import {
    Page, Toolbar, Panel, Row, Btn, Seg, Search, Select, Table, Tr, Td,
    Avatar, Status, Bar, Empty, Muted, StatBand,
} from '../ui/edge';
import { useT } from '../ui/edgeUtils';
import { useAuth } from '../../context/AuthContext';
import { useOrg } from '../../context/OrgContext';
import { useSection, money } from '../financial/financeHooks';
import {
    PROJECT_STATUSES, statusLabel, groupByStatus, projectProgress, matchProject, isClosed, deliveryLabel,
} from '../../services/projectAnalytics';
import { canSeeFinancials, canCreateProjects, portfolio, activeProjectCount } from '../../services/projectService';
import { isLimitReached, getPlanConfig } from '../../services/planConfig';
import { orgStore } from '../../services/orgStore';
import HealthChip from './HealthChip';
import { useProjectPins, togglePin, movePin, placePin, withPinsFirst, MAX_PINS } from './projectPins';
import { Pin, PinOff, GripVertical, FolderKanban, SearchX } from 'lucide-react';
import { projectRef } from './projectSlug';
import { countOf } from '../../utils/plural';

/* ══════════════════════════════════════════════════════════════════════════
   Projects.

   List by default: code, client, manager, dates, progress. And a board by
   status for the shape of the pipeline. Money columns appear only for people
   holding Project financials, and they come from project_portfolio(), never
   from sums over cached rows. Each person can pin projects to the top of the
   list and drag the pinned ones into the order they want (projectPins).
   ══════════════════════════════════════════════════════════════════════════ */

const STATUS_TONE = { active: 'accent', on_hold: 'warn', planned: 'neutral', completed: 'up', cancelled: 'mute' };

// Latest start first; a project with no start date by the day it was entered.
const startOf = (p) => String(p.start_date || p.created_at || '').slice(0, 10);
// The list's dates as the rest of the app writes them, with the day in two
// digits: "01 Apr 2026", "23 Nov 2026".
const longDate = (d) => new Date(`${String(d).slice(0, 10)}T00:00:00`)
    .toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const latestFirst = (a, b) => startOf(b).localeCompare(startOf(a))
    || String(b.created_at || '').localeCompare(String(a.created_at || ''));

export default function ProjectsPage() {
    const t = useT();
    const navigate = useNavigate();
    const { user } = useAuth();
    const { activeOrg } = useOrg();
    const [pins, setPins] = useProjectPins(activeOrg?.id, user?.id);
    const projects = useSection('projects');
    const milestones = useSection('project_milestones');
    const tasks = useSection('tasks');
    const members = useSection('project_members');
    const clients = useSection('customers');
    const employees = useSection('employees');

    const [view, setView] = useRememberedState('projects.view', 'list');
    const [query, setQuery] = useRememberedState('projects.query', '');
    // 'all' = every project not archived; 'archived' = only the archived ones.
    const [status, setStatus] = useRememberedState('projects.status', 'all');
    const [client, setClient] = useRememberedState('projects.type', 'all');
    const [manager, setManager] = useRememberedState('projects.manager', 'all');
    const [mine, setMine] = useRememberedState('projects.mine', false);
    const [healthFilter, setHealthFilter] = useRememberedState('projects.health', 'all');
    const [money_, setMoney] = useState({});
    // Where the list puts its Columns button: in the toolbar, beside New Project.
    const [colSlot, setColSlot] = useState(null);

    const fin = canSeeFinancials();
    const plan = orgStore.getProfile().plan || 'free';
    const atLimit = isLimitReached(plan, 'activeProjects', activeProjectCount());

    // Health for everyone who can see projects; margins only for those allowed
    // (project_portfolio returns them null otherwise).
    useEffect(() => {
        let cancelled = false;
        portfolio().then((rows) => {
            if (!cancelled) setMoney(Object.fromEntries(rows.map((r) => [r.project_id, r])));
        }).catch(() => {});
        return () => { cancelled = true; };
    }, [projects.length]);

    const clientName = useMemo(() => Object.fromEntries(clients.map((c) => [c.id, c.name || c.clientName])), [clients]);
    const empById = useMemo(() => Object.fromEntries(employees.map((e) => [e.id, e])), [employees]);
    const myEmployeeId = useMemo(() => employees.find((e) => e.user_id && e.user_id === user?.id)?.id || null, [employees, user]);

    const progressOf = useMemo(() => {
        const out = {};
        for (const p of projects) {
            out[p.id] = projectProgress(
                milestones.filter((m) => m.project_id === p.id),
                tasks.filter((x) => x.projectId === p.id),
            );
        }
        return out;
    }, [projects, milestones, tasks]);

    const filtered = useMemo(() => withPinsFirst(projects.filter((p) => {
        if (status === 'archived') { if (!p.archived_at) return false; }
        else if (p.archived_at) return false;
        if (status !== 'all' && status !== 'archived' && p.status !== status) return false;
        if (client === 'internal' && p.client_id) return false;
        if (client === 'client' && !p.client_id) return false;
        if (manager !== 'all' && p.manager_employee_id !== manager) return false;
        if (healthFilter !== 'all' && money_[p.id]?.health !== healthFilter) return false;
        if (mine) {
            const onIt = p.manager_employee_id === myEmployeeId
                || members.some((m) => m.project_id === p.id && m.employee_id === myEmployeeId && !m.end_date);
            if (!onIt) return false;
        }
        return matchProject(p, query, clientName[p.client_id]);
    }).sort(latestFirst), pins), [projects, status, client, manager, healthFilter, money_, mine, myEmployeeId, members, query, clientName, pins]);
    const pinnedShown = filtered.filter((p) => pins.includes(p.id)).map((p) => p.id);
    // A pinned project being dragged by its handle, and the pinned row it is over.
    const [drag, setDrag] = useState(null);
    const dragTo = (target) => setDrag((d) => (d && d.over !== target ? { ...d, over: target } : d));
    const dropPin = () => {
        if (drag?.over && drag.over !== drag.id) setPins((x) => placePin(x, drag.id, drag.over));
        setDrag(null);
    };

    const counts = useMemo(() => {
        const live = projects.filter((p) => !p.archived_at);
        return {
            open: live.filter((p) => !isClosed(p)).length,
            active: live.filter((p) => p.status === 'active').length,
            planned: live.filter((p) => p.status === 'planned').length,
            onHold: live.filter((p) => p.status === 'on_hold').length,
            all: live.length,
        };
    }, [projects]);

    const managers = useMemo(() => {
        const ids = [...new Set(projects.map((p) => p.manager_employee_id).filter(Boolean))];
        return ids.map((id) => empById[id]).filter(Boolean);
    }, [projects, empById]);

    const newProject = !canCreateProjects() ? null : atLimit ? (
        <Row gap={8}>
            <Muted>{getPlanConfig(plan).name} plan: {getPlanConfig(plan).limits.activeProjects} active projects reached</Muted>
            <Btn primary onClick={() => navigate('/pricing')}>Upgrade</Btn>
        </Row>
    ) : <Btn primary onClick={() => navigate('/projects/new')}>New project</Btn>;

    const open = (p) => navigate(`/projects/${projectRef(p.id)}`);
    const nameOf = (e) => e?.name || e?.full_name || e?.studentName || '';

    if (projects.length === 0) {
        return (
            <Page>
                <Toolbar right={newProject} sticky={false} />
                <Panel>
                    <Empty icon={FolderKanban} action={newProject}>
                        No projects yet. A project ties together the invoices, bills and expenses
                        of a piece of work, the people on it and its tasks, so you can see whether it pays.
                    </Empty>
                </Panel>
            </Page>
        );
    }

    const totalContract = fin ? filtered.reduce((s, p) => s + (Number(p.contract_value) || 0), 0) : null;
    // Open projects whose health has slipped.
    const attention = projects.filter((p) => !p.archived_at && !isClosed(p)
        && ['at_risk', 'off_track'].includes(money_[p.id]?.health)).length;

    return (
        <Page>
            {/* The headline numbers first, then the filters right over the list they narrow. */}
            <StatBand items={[
                {
                    label: 'Open projects', value: counts.open,
                    note: [counts.active && `${counts.active} active`, counts.onHold && `${counts.onHold} on hold`, counts.planned && `${counts.planned} planned`]
                        .filter(Boolean).join(' · ') || 'None open',
                },
                {
                    label: 'Needing attention', value: attention, tone: attention ? 'down' : undefined,
                    note: attention ? 'At risk or off track' : 'Every open project on track',
                },
                ...(fin ? [
                    { label: 'Contract value shown', value: money(totalContract), note: `Across ${countOf(filtered.length, 'project', 'projects')}` },
                    {
                        label: 'Net margin shown',
                        value: money(filtered.reduce((s, p) => s + (Number(money_[p.id]?.net_margin) || 0), 0)),
                        note: 'Invoiced revenue less direct costs and labour',
                    },
                ] : []),
            ]} />

            <Toolbar sticky={false} right={<>
                {view === 'list' && <span ref={setColSlot} style={{ display: 'inline-flex', alignItems: 'center' }} />}
                {newProject}
            </>}>
                <Seg value={view} onChange={setView} label="View" options={[
                    { id: 'list', label: 'List' }, { id: 'board', label: 'Board' },
                ]} />
                <Search value={query} onChange={setQuery} placeholder="Search name, code, client…" width={220} height={31} />
                {view === 'list' && (
                    <Seg value={status} onChange={setStatus} label="Status" options={[
                        { id: 'all', label: 'All' },
                        { id: 'planned', label: 'Planned' },
                        { id: 'active', label: 'Active' },
                        { id: 'on_hold', label: 'On hold' },
                        { id: 'completed', label: 'Completed' },
                        { id: 'cancelled', label: 'Cancelled' },
                        { id: 'archived', label: 'Archive' },
                    ]} />
                )}
                <Select aria-label="Client" value={client} onChange={(e) => setClient(e.target.value)} style={{ width: 160 }}>
                    <option value="all">All</option>
                    <option value="internal">Internal Only</option>
                    <option value="client">Client Only</option>
                </Select>
                {managers.length > 0 && (
                    <Select aria-label="Manager" value={manager} onChange={(e) => setManager(e.target.value)} style={{ width: 150 }}>
                        <option value="all">Any manager</option>
                        {managers.map((e) => <option key={e.id} value={e.id}>{nameOf(e)}</option>)}
                    </Select>
                )}
                {myEmployeeId && (
                    <Btn aria-pressed={mine} onClick={() => setMine((v) => !v)}>
                        {mine ? '✓ ' : ''}My projects
                    </Btn>
                )}
                <Select aria-label="Health" value={healthFilter} onChange={(e) => setHealthFilter(e.target.value)} style={{ width: 130 }}>
                    <option value="all">Any health</option>
                    <option value="on_track">On track</option>
                    <option value="at_risk">At risk</option>
                    <option value="off_track">Off track</option>
                </Select>
            </Toolbar>

            {view === 'board' ? (
                <Board projects={filtered} empById={empById}
                    progressOf={progressOf} onOpen={open} />
            ) : filtered.length === 0 ? (
                <Panel><Empty icon={SearchX}>Nothing matches those filters.</Empty></Panel>
            ) : (
                <Table id="projects" pickerIn={colSlot} cols={[
                    { key: 'sn', label: 'S.No', width: 56, always: true },
                    { key: 'c', label: 'Code', width: 110 },
                    { key: 'n', label: 'Project', always: true },
                    { key: 'cl', label: 'Type of Project', def: false },
                    { key: 'm', label: 'Manager' },
                    { key: 's', label: 'Status' },
                    { key: 'h', label: 'Health' },
                    { key: 'd', label: 'Start Date' },
                    { key: 'ed', label: 'End Date' },
                    { key: 'p', label: 'Progress', width: 120 },
                    { key: 'ty', label: 'Nature of Project', def: false },
                    { key: 'bt', label: 'Billing type', def: false },
                    { key: 'cur', label: 'Currency', def: false },
                    { key: 'tg', label: 'Tags', def: false },
                    { key: 'ae', label: 'Actual end', def: false },
                    { key: 'cr', label: 'Created', def: false },
                    ...(fin ? [
                        { key: 'v', label: 'Contract', align: 'right' },
                        { key: 'g', label: 'Net Margin', align: 'right' },
                        { key: 'gp', label: 'Net Margin (%)', align: 'right' },
                        { key: 'inv', label: 'Invoiced', align: 'right', def: false },
                        { key: 'col', label: 'Collected', align: 'right', def: false },
                        { key: 'out', label: 'Outstanding', align: 'right', def: false },
                        { key: 'ovd', label: 'Overdue', align: 'right', def: false },
                        { key: 'dc', label: 'Direct costs', align: 'right', def: false },
                        { key: 'lab', label: 'Labour cost', align: 'right', def: false },
                        { key: 'bud', label: 'Budget', align: 'right', def: false },
                    ] : []),
                    // Pinning lives at the end of the row; S.No holds the first place.
                    { key: 'pin', label: 'Pin', width: 96, align: 'right', always: true },
                ]}>
                    {(show) => filtered.map((p, i) => {
                        const prog = progressOf[p.id];
                        const mgr = empById[p.manager_employee_id];
                        const f = money_[p.id];
                        const dash = <span style={{ color: t.ghost }}>-</span>;
                        const amt = (v) => (v == null ? dash : money(v));
                        return (
                            <Tr key={p.id} onClick={() => open(p)} label={`Open ${p.name}`}
                                selected={!!drag && drag.over === p.id && drag.id !== p.id}>
                                {show('sn') && <Td muted nowrap>{i + 1}</Td>}
                                {show('c') && <Td muted nowrap>{p.code}</Td>}
                                {show('n') && (
                                    <Td nowrap>
                                        <span style={{ display: 'block', fontWeight: 500 }}>{p.name}</span>
                                        {/* Client or Internal is the Type of Project column; only an archive is said here. */}
                                        {p.archived_at && (
                                            <span style={{ display: 'block', fontSize: 11, color: t.faint, marginTop: 2 }}>Archived</span>
                                        )}
                                    </Td>
                                )}
                                {show('cl') && <Td nowrap>{p.client_id ? 'Client' : 'Internal'}</Td>}
                                {show('m') && (
                                    <Td nowrap>
                                        {mgr ? (
                                            <Row gap={8}><Avatar name={nameOf(mgr)} size={24} /><span style={{ fontSize: 13, color: t.text }}>{nameOf(mgr)}</span></Row>
                                        ) : dash}
                                    </Td>
                                )}
                                {show('s') && <Td nowrap><Status tone={STATUS_TONE[p.status]}>{statusLabel(p.status)}</Status></Td>}
                                {show('h') && <Td nowrap><HealthChip health={f?.health} reasons={f?.health_reasons || []} /></Td>}
                                {show('d') && <Td muted nowrap>{p.start_date ? longDate(p.start_date) : dash}</Td>}
                                {show('ed') && <Td muted nowrap>{p.target_end_date ? longDate(p.target_end_date) : dash}</Td>}
                                {show('p') && (
                                    <Td>
                                        {prog == null ? dash : (
                                            <Row gap={8}>
                                                <span style={{ flex: 1 }}><Bar value={prog} max={1} height={4} /></span>
                                                <Muted>{Number(prog * 100).toFixed(2)}%</Muted>
                                            </Row>
                                        )}
                                    </Td>
                                )}
                                {show('ty') && <Td nowrap muted>{deliveryLabel(p.delivery_method) || '-'}</Td>}
                                {show('bt') && <Td nowrap muted>{p.billing_type ? String(p.billing_type).replace(/_/g, ' ') : '-'}</Td>}
                                {show('cur') && <Td nowrap muted>{p.currency || '-'}</Td>}
                                {show('tg') && <Td muted>{p.tags?.length ? p.tags.join(', ') : '-'}</Td>}
                                {show('ae') && <Td muted nowrap>{p.actual_end_date ? longDate(p.actual_end_date) : '-'}</Td>}
                                {show('cr') && <Td muted nowrap>{p.created_at ? longDate(p.created_at) : '-'}</Td>}
                                {show('v') && <Td align="right" nowrap>{money(p.contract_value)}</Td>}
                                {show('g') && (
                                    <Td align="right" nowrap>
                                        {f?.net_margin == null ? dash : (
                                            <span style={{ color: Number(f.net_margin) < 0 ? t.down : t.text }}>{money(f.net_margin)}</span>
                                        )}
                                    </Td>
                                )}
                                {/* The margin as a share of revenue, in its own column (it used to trail the amount). */}
                                {show('gp') && (
                                    <Td align="right" nowrap>
                                        {f?.net_margin_pct == null ? dash : (
                                            <span style={{ color: Number(f.net_margin_pct) < 0 ? t.down : t.text }}>{Number(f.net_margin_pct).toFixed(2)}%</span>
                                        )}
                                    </Td>
                                )}
                                {show('inv') && <Td align="right" nowrap>{amt(f?.revenue_invoiced)}</Td>}
                                {show('col') && <Td align="right" nowrap>{amt(f?.revenue_collected)}</Td>}
                                {show('out') && <Td align="right" nowrap>{amt(f?.outstanding_receivable)}</Td>}
                                {show('ovd') && <Td align="right" nowrap>{amt(f?.overdue_receivable)}</Td>}
                                {show('dc') && <Td align="right" nowrap>{amt(f?.direct_costs)}</Td>}
                                {show('lab') && <Td align="right" nowrap>{amt(f?.labour_cost)}</Td>}
                                {show('bud') && (
                                    <Td align="right" nowrap>
                                        {money((Number(p.budget_labour) || 0) + (Number(p.budget_vendor) || 0) + (Number(p.budget_other) || 0))}
                                    </Td>
                                )}
                                {show('pin') && (
                                    <Td align="right" nowrap>
                                        <PinControls id={p.id} name={p.name} pinned={pins.includes(p.id)} full={pins.length >= MAX_PINS}
                                            canMove={pinnedShown.length > 1} dragging={drag?.id === p.id}
                                            onToggle={() => setPins((x) => togglePin(x, p.id))}
                                            onMove={(by) => setPins((x) => movePin(x, p.id, by))}
                                            onDragStart={() => setDrag({ id: p.id, over: p.id })}
                                            onDragOver={(target) => dragTo(pinnedShown.includes(target) ? target : null)}
                                            onDrop={dropPin} onCancel={() => setDrag(null)} />
                                    </Td>
                                )}
                            </Tr>
                        );
                    })}
                </Table>
            )}
        </Page>
    );
}

/**
 * Pin / unpin, and for a pinned project a handle to drag it into place among
 * the pinned (a grabbing hand while it moves; the row it is over is
 * highlighted). From the keyboard, the arrow keys on the handle move it.
 */
function PinControls({ id, name, pinned, full, canMove, dragging, onToggle, onMove, onDragStart, onDragOver, onDrop, onCancel }) {
    const t = useT();
    // The row opens the project on click; these buttons do their own thing.
    const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
    const btn = (label, onClick, children, disabled, pressed) => (
        <button type="button" aria-label={label} title={label} disabled={disabled} aria-pressed={pressed}
            onClick={stop(onClick)} className="edge-btn"
            style={{
                width: 28, height: 28, padding: 0, display: 'inline-grid', placeItems: 'center', borderRadius: 8,
                border: '1px solid ' + (pressed ? 'transparent' : t.line), background: pressed ? t.accentSoft : t.panelAlt,
                color: disabled ? t.ghost : pressed ? t.accent : t.faint, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1,
            }}>{children}</button>
    );
    // The pinned row under the pointer: its handle carries the project's id.
    const rowAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('tr')?.querySelector('[data-pin-id]')?.dataset.pinId || null;
    return (
        <span style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }}>
            {/* Pinned projects also sit in the side rail: at most MAX_PINS. */}
            {btn(pinned ? `Unpin ${name}` : full ? `Up to ${countOf(MAX_PINS, 'project', 'projects')} can be pinned. Unpin one first.` : `Pin ${name} to the top and the side bar`, onToggle,
                pinned ? <PinOff size={13} aria-hidden="true" /> : <Pin size={13} aria-hidden="true" />, !pinned && full, pinned)}
            {pinned && canMove ? (
                <button type="button" data-pin-id={id} className="edge-btn"
                    aria-label={`Drag to reorder ${name}. Arrow keys move it up or down.`} title="Drag to reorder"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); onMove(e.key === 'ArrowUp' ? -1 : 1); }
                    }}
                    onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        onDragStart();
                    }}
                    onPointerMove={(e) => { if (dragging) onDragOver(rowAt(e)); }}
                    onPointerUp={(e) => { if (dragging) { e.stopPropagation(); onDrop(); } }}
                    onPointerCancel={onCancel}
                    onLostPointerCapture={() => { if (dragging) onCancel(); }}
                    style={{
                        width: 28, height: 28, padding: 0, display: 'inline-grid', placeItems: 'center', borderRadius: 8,
                        border: '1px solid ' + (dragging ? t.accent : t.line), background: dragging ? t.accentSoft : t.panelAlt,
                        color: dragging ? t.accent : t.faint, cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none',
                    }}>
                    <GripVertical size={14} aria-hidden="true" />
                </button>
            ) : pinned ? <span data-pin-id={id} style={{ width: 28 }} /> : null}
        </span>
    );
}

function Board({ projects, empById, progressOf, onOpen }) {
    const t = useT();
    const groups = groupByStatus(projects);
    return (
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', alignItems: 'start' }}>
            {PROJECT_STATUSES.map((s) => (
                <section key={s.id} aria-label={s.label} style={{
                    border: '1px solid ' + t.line, borderRadius: 16, minWidth: 0, background: t.card, boxShadow: t.highlight, overflow: 'hidden',
                }}>
                    <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid ' + t.line, background: t.panelAlt }}>
                        <span style={{ flex: 1 }}><Status tone={STATUS_TONE[s.id]}>{s.label}</Status></span>
                        <span style={{ fontSize: 12, fontWeight: 600, color: t.dim, minWidth: 22, height: 22, display: 'grid', placeItems: 'center', borderRadius: 99, background: t.card, border: '1px solid ' + t.line }}>{groups[s.id].length}</span>
                    </header>
                    <div style={{ display: 'grid', gap: 8, padding: 10 }}>
                        {groups[s.id].length === 0
                            ? <div style={{ padding: '18px 6px', textAlign: 'center', fontSize: 11.5, color: t.ghost }}>Nothing here</div>
                            : groups[s.id].map((p) => {
                                const prog = progressOf[p.id];
                                const mgr = empById[p.manager_employee_id];
                                return (
                                    <button key={p.id} type="button" onClick={() => onOpen(p)} className="edge-tr" style={{
                                        textAlign: 'left', border: '1px solid ' + t.line, borderRadius: 12, padding: 12,
                                        background: t.panelAlt, cursor: 'pointer', color: t.text, fontFamily: 'inherit',
                                    }}>
                                        <span style={{ display: 'block', fontSize: 11, color: t.faint }}>{p.code}</span>
                                        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, margin: '3px 0 6px' }}>{p.name}</span>
                                        <span style={{ display: 'block', fontSize: 11.5, color: t.faint, marginBottom: 8 }}>
                                            {p.client_id ? 'Client' : 'Internal'}
                                            {mgr ? ` · ${mgr.name || mgr.full_name || ''}` : ''}
                                        </span>
                                        {prog != null && <Row gap={8}><span style={{ flex: 1 }}><Bar value={prog} max={1} height={5} /></span><Muted>{Math.round(prog * 100)}%</Muted></Row>}
                                    </button>
                                );
                            })}
                    </div>
                </section>
            ))}
        </div>
    );
}

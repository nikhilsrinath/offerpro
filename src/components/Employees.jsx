import { Users } from 'lucide-react';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { storageService } from '../services/storageService';
import { documentStore } from '../services/documentStore';
import { createPortalLink } from '../services/portalService';
import { orgStore } from '../services/orgStore';
import DepartmentsPanel from './people/DepartmentsPanel';
import { deptColor, departmentRows } from './people/departments';
import { useOrg } from '../context/OrgContext';
import { useAuth } from '../context/AuthContext';
import EmployeeForm from './EmployeeForm';
import MemberAccess from './settings/MemberAccess';
import { EmployeePhotoFill } from './shared/EmployeeAvatar';
import { portalAccessService } from '../services/portalAccessService';
import {
    Page, Toolbar, Panel, Grid, Row, Btn, Seg, Search, Field, Input, Select, Textarea,
    Table, Tr, Td, Avatar, Status, Bar, StatBand, Empty, Loading, Modal,
    ConfirmBtn, Muted, Label,
} from './ui/edge';
import { useT, fmtDate, MONO } from './ui/edgeUtils';
import { useEmployeeWork } from './people/useEmployeeWork';
import {
    TodayStrip, AttendanceSection, LeaveSection, LeaveSummary,
} from './people/EmployeeWorkInsights';
import EmployeeProjects from './people/EmployeeProjects';
import { useEmployeeProjects } from './people/useEmployeeProjects';
import { PhotoPortrait, Kpi } from './portal/me/portalKit';
import { daysUntilBirthday, useWindowWidth, hoursLabel } from './portal/me/portalUtils';
import { initialQuery } from '../services/urlQuery';
import PaySalaryPanel from './people/PaySalaryPanel';
import EmployeePayments from './people/EmployeePayments';
import EmploymentHistory from './people/EmploymentHistory';
import { stintsFor, servedLabel } from '../shared/employment';
import NoticeForm from './people/NoticeForm';
import { confirmDialog } from '../services/confirm';
import { useSection } from './financial/financeHooks';
import { monthlySalary, hasSalary, salaryPaidIn, monthKeyOf, monthName } from '../shared/payroll';
import { formatCurrency } from '../shared/currency.js';
import { countOf } from '../utils/plural';

const FREQ_SHORT = { Monthly: '/ mo', Yearly: '/ yr', Weekly: '/ wk', 'One-time': 'one-time' };
const salaryLabel = (emp) => (hasSalary(emp)
    ? (emp.isPaid === false || emp.isPaid === 'false' ? 'Unpaid'
        : `${formatCurrency(emp.salary, { currency: emp.currency })} ${FREQ_SHORT[emp.paymentFrequency] || '/ mo'}`)
    : null);

/* ══════════════════════════════════════════════════════════════════════════
   Employee registry.

   Two views over one list: a table for scanning many people and reading a
   column, and cards for browsing when you are looking for a face rather than
   a field. Departments are a filter you click, not a modal you open. And the
   department editor is a panel beside the list rather than on top of it.

   Everything a single person needs (portal login, role change, exit) is inside
   that person's sheet, in the order you would actually do it, instead of a row
   of icon buttons whose meanings have to be learned.
   ══════════════════════════════════════════════════════════════════════════ */

const TYPE_LABEL = {
    fulltime: 'Full-time',
    parttime: 'Part-time',
    internship: 'Intern',
    intern: 'Intern',
    contract: 'Contract',
    collaboration: 'Contract',
};

function getDisplayName(emp) {
    if (emp.studentName) return emp.studentName;
    const first = (emp.first_name || '').trim();
    const last = (emp.last_name || '').trim();
    if (first || last) return `${first} ${last}`.trim();
    return '';
}

// Date of joining, then the order added.
function byJoining(a, b) {
    const day = (e) => new Date(e.startDate || String(e.created_at || '').slice(0, 10) || 0).getTime() || 0;
    return day(a) - day(b) || new Date(a.created_at || 0) - new Date(b.created_at || 0);
}

/* ── portal access ────────────────────────────────────────────────────────── */

const ACCESS_LABEL = {
    active: 'Can sign in',
    invited: 'Invitation sent',
    revoked: 'Access turned off',
    none: 'No login yet',
    unknown: 'Checking…',
};

function PortalAccess({ emp, orgId, onChanged }) {
    const t = useT();
    const [row, setRow] = useState(null);
    const [state, setState] = useState('unknown');
    const [busy, setBusy] = useState(false);
    const [creds, setCreds] = useState(null);   // in memory only, never stored
    const [note, setNote] = useState('');
    const [error, setError] = useState('');
    const [copied, setCopied] = useState('');

    const load = useCallback(() => {
        if (!orgId) return;
        portalAccessService.states(orgId)
            .then((all) => {
                const r = all[emp.id] || null;
                setRow(r);
                setState(r?.state || (emp.user_id ? 'active' : 'none'));
            })
            .catch(() => setState(emp.user_id ? 'active' : 'none'));
    }, [orgId, emp.id, emp.user_id]);

    useEffect(load, [load]);

    const run = async (fn) => {
        setBusy(true); setError(''); setNote('');
        try { await fn(); load(); onChanged?.(); }
        catch (err) { setError(err.message || 'That did not work.'); }
        finally { setBusy(false); }
    };

    const create = () => run(async () => {
        const res = await portalAccessService.createLogin(emp.id);
        if (res.outcome === 'created') setCreds({ email: res.email, password: res.password });
        else if (res.outcome === 'linked') setNote(`${res.email} already has an Opstead login. They sign in with the password they already use, so there is nothing to hand over.`);
        else setNote('They already have portal access.');
    });

    const reset = () => run(async () => {
        const password = await portalAccessService.resetPassword(emp.id);
        setCreds({ email: emp.email, password });
    });

    const revoke = () => run(async () => {
        await portalAccessService.revokeLogin(emp.id);
        setCreds(null);
    });

    const handover = () => [
        'Your employee portal is ready.',
        `Sign in at: ${window.location.origin}/login`,
        `Email: ${creds.email}`,
        `Password: ${creds.password}`,
        'Please change the password once you are in.',
    ].join('\n');

    const copy = async (what, value) => {
        await navigator.clipboard.writeText(value);
        setCopied(what);
        setTimeout(() => setCopied(''), 2000);
    };

    return (
        <Panel title="Portal login" note={state !== 'unknown' ? ACCESS_LABEL[state] : undefined} pad={13}>
            {creds && (
                <div style={{
                    border: '1px solid ' + t.lineStrong, borderRadius: 8,
                    padding: 11, marginBottom: 11, background: t.panelAlt,
                }}>
                    <div style={{ display: 'grid', gap: 6, marginBottom: 10 }}>
                        <Row><span style={{ width: 62, flexShrink: 0 }}><Label>Email</Label></span>
                            <code style={{ fontSize: 12.5, color: t.text, wordBreak: 'break-all' }}>{creds.email}</code></Row>
                        <Row><span style={{ width: 62, flexShrink: 0 }}><Label>Password</Label></span>
                            <code style={{ fontSize: 12.5, color: t.text }}>{creds.password}</code></Row>
                    </div>
                    <Row wrap gap={7}>
                        <Btn size="sm" primary onClick={() => copy('all', handover())}>
                            {copied === 'all' ? 'Copied' : 'Copy message to send'}
                        </Btn>
                        <Btn size="sm" onClick={() => copy('pw', creds.password)}>
                            {copied === 'pw' ? 'Copied' : 'Copy password'}
                        </Btn>
                        <Btn size="sm" onClick={() => setCreds(null)}>Done</Btn>
                    </Row>
                    <div style={{ fontSize: 11.5, color: t.down, marginTop: 9, lineHeight: 1.6 }}>
                        Shown once. Nothing stores this password. If it is lost, generate a new one.
                    </div>
                </div>
            )}

            {state === 'unknown' ? null : state === 'active' ? (
                <>
                    <p style={{ margin: '0 0 10px', fontSize: 12, color: t.faint, lineHeight: 1.7 }}>
                        {emp.email} signs in on the normal sign-in page and lands on their own portal
                        with attendance, leave and announcements. Archiving them removes it.
                    </p>
                    <Row wrap gap={7}>
                        {row?.can_reset_password && (
                            <Btn size="sm" onClick={reset} disabled={busy}>{busy ? 'Working…' : 'New password'}</Btn>
                        )}
                        <Btn size="sm" onClick={revoke} disabled={busy}>Turn off access</Btn>
                    </Row>
                </>
            ) : (
                <>
                    <p style={{ margin: '0 0 10px', fontSize: 12, color: t.faint, lineHeight: 1.7 }}>
                        {!emp.email
                            ? 'Add an email address first. That is the username.'
                            : `Creates a login for ${emp.email} and a password you hand over. No invitation to accept, no email to wait for.`}
                    </p>
                    <Btn size="sm" primary onClick={create} disabled={busy || !emp.email}>
                        {busy ? 'Creating…' : state === 'revoked' ? 'Turn access back on' : 'Create login'}
                    </Btn>
                </>
            )}

            {note && <div style={{ fontSize: 12, color: t.dim, marginTop: 9, lineHeight: 1.6 }}>{note}</div>}
            {error && <div style={{ fontSize: 12, color: t.down, marginTop: 9 }}>{error}</div>}
        </Panel>
    );
}

/* ── person sheet ─────────────────────────────────────────────────────────── */

/**
 * One person's sheet. With `former` it is an ex-employee's (ExEmployees.jsx):
 * the same profile and history, read only, with when and why they left, and
 * Delete and Revert (`onRevert`) in place of the actions on someone current.
 */
export function Detail({ emp, orgId, org, onClose, onDelete, onEdit, onPay, onEnd, onNotice, onRevert, former = false, canSeePay, initialTab = 'overview', currentUserEmail, departments = [] }) {
    const t = useT();
    const name = getDisplayName(emp);
    const [view, setView] = useState('detail');   // detail | role_change | termination
    const [link, setLink] = useState(null);
    const [busy, setBusy] = useState(false);
    const [copied, setCopied] = useState(false);
    const [accessKey, setAccessKey] = useState(0);   // remounts MemberAccess after a login changes
    const [tab, setTab] = useState(initialTab);      // overview | attendance | leave | access | payment
    const work = useEmployeeWork(emp, orgId);
    const projects = useEmployeeProjects(emp.id);
    // Every time they worked here (0123): tenure counts these, gaps left out.
    const allStints = useSection('employment_stints');
    const stints = useMemo(() => stintsFor(allStints, emp), [allStints, emp]);

    const winW = useWindowWidth();
    const isSelf = currentUserEmail && (emp.email || '').toLowerCase() === currentUserEmail.toLowerCase();

    const [rc, setRc] = useState({
        newRole: emp.role || '', newDepartment: emp.department || '',
        newSalary: '', salaryFrequency: 'month', effectiveDate: '', message: '',
    });
    const [term, setTerm] = useState({ lastDay: '', message: '' });

    const back = () => { setView('detail'); setLink(null); setCopied(false); };

    const issue = async (type) => {
        setBusy(true);
        documentStore.setContext(orgId);
        await documentStore.init();

        const company_profile = {
            company_name: org?.company_name || '', logo_url: org?.logo_url || '',
            company_email: org?.company_email || '', company_phone: org?.company_phone || '',
            address: org?.company_address || '',
        };
        const common = {
            status: 'sent', issued_to: name,
            recipient_email: emp.email || '', recipient_phone: emp.phone || '',
            current_role: emp.role || '', current_department: emp.department || '',
            employee_id: emp.id, company_profile,
            issue_date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
            created_at: new Date().toISOString(),
        };

        // Only a role change is issued from here; a notice of termination is
        // written from the template in the Payment tab (NoticeForm).
        const doc = {
            ...common, type, title: `Role Change – ${name}`,
            new_role: rc.newRole, new_department: rc.newDepartment || emp.department || '',
            effective_date: rc.effectiveDate,
            new_salary: rc.newSalary ? Number(rc.newSalary) : null,
            salary_frequency: rc.salaryFrequency, message: rc.message,
        };

        const saved = await documentStore.save(doc);
        const { url } = await createPortalLink({ orgId, documentId: saved.id, recipientEmail: emp.email });
        setLink(url);
        setBusy(false);
    };

    const copyLink = async () => {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const sentBox = (what) => (
        <div style={{ border: '1px solid ' + t.lineStrong, borderRadius: 8, padding: 13, background: t.panelAlt }}>
            <div style={{ fontSize: 13, color: t.text, marginBottom: 4 }}>{what} is ready</div>
            <p style={{ margin: '0 0 10px', fontSize: 12, color: t.faint, lineHeight: 1.7 }}>
                Send {name} this link. They read it, and acknowledge it there.
            </p>
            <code style={{
                display: 'block', fontSize: 11.5, color: t.dim, wordBreak: 'break-all',
                padding: '8px 10px', border: '1px solid ' + t.line, borderRadius: 6, marginBottom: 10,
            }}>{link}</code>
            <Row gap={7}>
                <Btn size="sm" primary onClick={copyLink}>{copied ? 'Copied' : 'Copy link'}</Btn>
                <Btn size="sm" onClick={back}>Done</Btn>
            </Row>
        </div>
    );

    if (view === 'role_change') {
        return (
            <Modal open onClose={onClose} title={'Role change: ' + name}
                note="Issues a notice they acknowledge in their portal"
                footer={!link && (
                    <>
                        <Btn onClick={back}>Back</Btn>
                        <Btn primary onClick={() => issue('role_change')} disabled={busy || !rc.newRole || !rc.effectiveDate}>
                            {busy ? 'Preparing…' : 'Create notice'}
                        </Btn>
                    </>
                )}>
                {link ? sentBox('The role change notice') : (
                    <Grid min={200} gap={13}>
                        <Field required label="New role"><Input value={rc.newRole} onChange={(e) => setRc({ ...rc, newRole: e.target.value })} placeholder="Senior Engineer" /></Field>
                        <Field label="New department">
                            <Select value={rc.newDepartment} onChange={(e) => setRc({ ...rc, newDepartment: e.target.value })}>
                                <option value="">Unchanged</option>
                                {departments.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
                            </Select>
                        </Field>
                        <Field required label="Effective from"><Input type="date" value={rc.effectiveDate} onChange={(e) => setRc({ ...rc, effectiveDate: e.target.value })} /></Field>
                        <Field label="New salary" hint="Leave blank if pay is unchanged">
                            <Row gap={6}>
                                <Input type="number" value={rc.newSalary} onChange={(e) => setRc({ ...rc, newSalary: e.target.value })} placeholder="0" />
                                <Select value={rc.salaryFrequency} onChange={(e) => setRc({ ...rc, salaryFrequency: e.target.value })} style={{ width: 92 }}>
                                    <option value="month">per month</option>
                                    <option value="year">per year</option>
                                </Select>
                            </Row>
                        </Field>
                        <Field label="Message" wide>
                            <Textarea value={rc.message} onChange={(e) => setRc({ ...rc, message: e.target.value })}
                                placeholder="Anything you want them to read alongside the change." />
                        </Field>
                    </Grid>
                )}
            </Modal>
        );
    }

    // Ends the employment now: they move to Ex-Employees, with the last
    // working day as the exit date. A notice is written from the Payment tab.
    const endNow = async () => {
        if (!(await confirmDialog({
            title: 'End employment',
            message: `End ${name || 'this person'}'s employment, with ${fmtDate(term.lastDay)} as the last working day? They move to Ex-Employees now.`,
            confirmLabel: 'End',
        }))) return;
        setBusy(true);
        try {
            await onEnd({ lastDay: term.lastDay, reason: term.message });
        } finally {
            setBusy(false);
        }
    };

    if (view === 'termination') {
        return (
            <Modal open onClose={onClose} title={'End employment: ' + name}
                note="They move to Ex-Employees as soon as you press End"
                footer={(
                    <>
                        <Btn onClick={back}>Back</Btn>
                        <Btn primary onClick={endNow} disabled={busy || !term.lastDay}>
                            {busy ? 'Ending…' : 'End'}
                        </Btn>
                    </>
                )}>
                <Field required label="Last working day">
                    <Input type="date" value={term.lastDay} onChange={(e) => setTerm({ ...term, lastDay: e.target.value })} />
                </Field>
                <div style={{ height: 13 }} />
                <Field label="Reason" hint="Kept on their record in Ex-Employees">
                    <Textarea value={term.message} onChange={(e) => setTerm({ ...term, message: e.target.value })} />
                </Field>
            </Modal>
        );
    }

    // Tenure is the time actually served: each stint to the day it ended (a
    // former employee's last one to the day they left), the gaps between left out.
    const leftOn = former ? (emp.exited_at || emp.terminated_at || null) : null;
    const tenure = servedLabel(stints);
    const bdayIn = daysUntilBirthday(emp.date_of_birth);
    const stacked = winW < 900;
    const narrow = winW < 1180;
    const link2 = { color: t.text, textDecoration: 'none' };

    const facts = [
        ['Employee ID', emp.employee_code],
        ['Department', emp.department && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: deptColor(emp.department, departments) }} />
                {emp.department}
            </span>
        )],
        ['Employment', TYPE_LABEL[emp.offerType]],
        ['Salary', salaryLabel(emp)],
        ['Reports To', emp.supervisorName],
        ['Joined', emp.startDate && fmtDate(emp.startDate)],
        ['Ends', !former && emp.endDate ? fmtDate(emp.endDate) : null],
        ['Left', leftOn && fmtDate(leftOn)],
        ['Reason', former && (emp.termination_reason || emp.exit_reason)],
        ['Email', emp.email && <a href={`mailto:${emp.email}`} style={link2}>{emp.email}</a>],
        ['Phone', emp.phone && <a href={`tel:${emp.phone}`} style={link2}>{emp.phone}</a>],
        ['Birthday', emp.date_of_birth && (
            <>
                {fmtDate(emp.date_of_birth)}
                {bdayIn != null && bdayIn <= 30 && (
                    <span style={{ color: t.faint }}> · {bdayIn === 0 ? 'today' : `in ${bdayIn}d`}</span>
                )}
            </>
        )],
        ['Address', emp.address],
        ['Emergency', (emp.emergency_contact_name || emp.emergency_contact_phone) && (
            <>
                {emp.emergency_contact_name || '-'}
                {emp.emergency_contact_phone && (
                    <> · <a href={`tel:${emp.emergency_contact_phone}`} style={link2}>{emp.emergency_contact_phone}</a></>
                )}
            </>
        )],
    ].filter(([, v]) => v);

    /* ── left: who they are. Fixed on desktop: it never scrolls. ── */
    const profile = (
        <aside style={{
            display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0,
            padding: 20, boxSizing: 'border-box',
            ...(stacked ? { borderBottom: '1px solid ' + t.line } : { borderRight: '1px solid ' + t.line, overflow: 'hidden', background: t.panelAlt }),
        }}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                <div style={{ width: 92, flexShrink: 0 }}>
                    <PhotoPortrait name={name} path={emp.photo_path} radius={12} initialsSize={30} />
                </div>
                <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 17, fontWeight: 500, letterSpacing: '-0.02em', color: t.text, wordBreak: 'break-word' }}>{name}</div>
                    <div style={{ fontSize: 12.5, color: t.dim, marginTop: 3 }}>{emp.role || 'No role set'}</div>
                    {tenure && <div style={{ fontSize: 12, color: t.faint, marginTop: 3 }}>{tenure} {former ? 'with the company' : 'here'}{stints.length > 1 ? ` across ${stints.length} stints` : ''}</div>}
                </div>
            </div>

            <Row gap={6} wrap>
                {former && <Status tone="down">Former Employee</Status>}
                <Status tone={emp.user_id ? 'up' : 'mute'}>{emp.user_id ? 'Portal Active' : 'No Portal Login'}</Status>
                {projects.current.length > 0 && <Status tone="accent">{projects.current.length} Project{projects.current.length === 1 ? '' : 's'}</Status>}
            </Row>

            <div style={{ border: '1px solid ' + t.line, borderRadius: 10, background: t.card, minHeight: 0 }}>
                {facts.map(([k, v], i) => (
                    <div key={k} style={{
                        display: 'flex', gap: 12, padding: '9px 14px', alignItems: 'baseline',
                        borderTop: i ? '1px solid ' + t.lineSoft : 'none',
                    }}>
                        <span style={{ width: 96, flexShrink: 0, fontSize: 11.5, color: t.faint }}>{k}</span>
                        <span style={{
                            flex: 1, fontSize: 12.5, color: t.text, minWidth: 0, lineHeight: 1.45,
                            overflowWrap: 'anywhere',
                        }} title={typeof v === 'string' ? v : undefined}>{v}</span>
                    </div>
                ))}
            </div>
        </aside>
    );

    /* ── right: everything about how they work, in four tabs ── */
    const kpis = work.loading ? null : (
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: narrow ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))' }}>
            {projects.canView && (
                <Kpi label="Projects" value={projects.current.length}
                    note={projects.current.length ? `${Number(projects.allocation).toFixed(2)}% of time allocated` : 'Not on a project now'} />
            )}
            <Kpi label="Attendance" share={work.thisMonth.rate}
                value={work.thisMonth.rate == null ? '-' : `${Number(work.thisMonth.rate * 100).toFixed(2)}%`}
                note={`${work.thisMonth.daysWorked} of ${countOf(work.thisMonth.expected, 'day', 'days')} this month`} />
            <Kpi label="Hours This Month" value={hoursLabel(work.thisMonth.minutes)} note={`${work.streak}-day streak`} />
            <Kpi label="Leave Left" value={work.balances.length ? `${work.leaveLeft}d` : '-'}
                note={work.pending.length ? `${work.pending.length} request${work.pending.length === 1 ? '' : 's'} pending` : 'Nothing pending'} />
        </div>
    );

    const tabBody = tab === 'access' ? (
        <div style={{ display: 'grid', gap: 12, alignItems: 'start' }}>
            <PortalAccess emp={emp} orgId={orgId} onChanged={() => setAccessKey((k) => k + 1)} />
            <MemberAccess key={accessKey} email={emp.email} name={name} />
        </div>
    ) : tab === 'payment' ? <EmployeePayments emp={emp} narrow={narrow} onNotice={onNotice} />
        : work.loading ? <Loading>Loading work history…</Loading>
        : tab === 'attendance' ? <AttendanceSection work={work} narrow={narrow} />
            : tab === 'leave' ? <LeaveSection work={work} narrow={narrow} />
                : (
                    <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
                        <TodayStrip work={work} />
                        {kpis}
                        <EmployeeProjects data={projects} />
                        <LeaveSummary work={work} narrow={narrow} />
                        <EmploymentHistory emp={emp} former={former} />
                        {emp.bio && (
                            <Panel title="About" pad={14}>
                                <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.65, color: t.dim, whiteSpace: 'pre-wrap' }}>{emp.bio}</p>
                            </Panel>
                        )}
                    </div>
                );

    const tabs = (
        <div style={{ padding: '12px 16px', borderBottom: '1px solid ' + t.line, flexShrink: 0, overflowX: 'auto' }}>
            <Seg value={tab} onChange={setTab} label="Employee sections" options={[
                { id: 'overview', label: 'Overview' },
                { id: 'attendance', label: 'Attendance' },
                { id: 'leave', label: 'Leave' },
                // A former employee's sign-in is dealt with in Settings → Members.
                ...(former ? [] : [{ id: 'access', label: 'Access' }]),
                // Pay is owner/admin-only, so the payments made to them are too.
                ...(canSeePay ? [{ id: 'payment', label: 'Payment' }] : []),
            ]} />
        </div>
    );

    return (
        <Modal open onClose={onClose} width={1440}
            title={name || 'Employee'} note={[emp.role, emp.department].filter(Boolean).join(' · ') || undefined}
            footer={former ? (
                <>
                    <ConfirmBtn size="md" label="Delete record" confirmLabel="Delete" title="Delete ex-employee"
                        message={`Delete ${name || 'this person'} from the archive? This removes the record permanently and cannot be undone.`} onConfirm={() => onDelete(emp.id)} />
                    <div style={{ flex: 1 }} />
                    <Btn onClick={onClose}>Close</Btn>
                    {onRevert && <Btn primary onClick={onRevert}>Revert</Btn>}
                </>
            ) : (
                <>
                    {!isSelf && <ConfirmBtn size="md" label="Delete record" confirmLabel="Delete" title="Delete employee"
                        message={`Are you sure you want to delete ${name || 'this employee'} from the registry? This cannot be undone.`} onConfirm={() => onDelete(emp.id)} />}
                    <div style={{ flex: 1 }} />
                    <Btn onClick={() => setView('termination')}>End employment</Btn>
                    <Btn onClick={() => setView('role_change')}>Role change</Btn>
                    {onPay && <Btn variant="teal" onClick={onPay}>Pay salary</Btn>}
                    <Btn primary onClick={onEdit}>Edit details</Btn>
                </>
            )}>
            {stacked ? (
                <div style={{ margin: 0 }}>
                    {profile}
                    {tabs}
                    <div style={{ padding: 16 }}>{tabBody}</div>
                </div>
            ) : (
                // Fills the panel body exactly: the left column is fixed, only
                // the right column scrolls.
                <div style={{
                    margin: 0, height: '100%', display: 'grid',
                    gridTemplateColumns: '320px minmax(0, 1fr)', overflow: 'hidden',
                }}>
                    {profile}
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
                        {tabs}
                        <div key={tab} className="edge-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 16 }}>
                            {tabBody}
                        </div>
                    </div>
                </div>
            )}
        </Modal>
    );
}

/* ── page ─────────────────────────────────────────────────────────────────── */

export default function Employees() {
    const t = useT();
    const navigate = useNavigate();
    const { activeOrg } = useOrg();
    const { user } = useAuth();

    const [employees, setEmployees] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [query, setQuery] = useState(initialQuery);
    // Latest to join first.
    const [sortBy, setSortBy] = useState('date_desc');
    const [view, setView] = useState('table');
    const [type, setType] = useState('all');
    const [dept, setDept] = useState(null);
    const [loading, setLoading] = useState(true);
    const [showDepts, setShowDepts] = useState(false);
    const [selected, setSelected] = useState(null);
    const [addingSelf, setAddingSelf] = useState(false);
    const [editing, setEditing] = useState(null);
    const [paying, setPaying] = useState(null);
    // The notice being written ({ emp, notice }), and the sheet tab to come back to.
    const [noticeFor, setNoticeFor] = useState(null);
    const [sheetTab, setSheetTab] = useState('overview');
    // Where the table puts its Columns button: in the toolbar, beside Departments.
    const [colSlot, setColSlot] = useState(null);

    // Salary is admin-only: everyone else gets no pay back, and sees no column.
    const expenses = useSection('expenses');
    const thisMonth = monthKeyOf();
    const paidNow = useMemo(() => salaryPaidIn(expenses, thisMonth), [expenses, thisMonth]);

    const ownerEmail = (activeOrg?.company_email || '').toLowerCase();
    const ownerEmployee = employees.find((e) => (e.email || '').toLowerCase() === ownerEmail);
    const ownerHasName = ownerEmployee && getDisplayName(ownerEmployee);

    const loadDepartments = useCallback(async () => {
        setDepartments(await storageService.getDepartments(activeOrg?.id));
    }, [activeOrg?.id]);

    const loadEmployees = useCallback(async () => {
        setLoading(true);
        const orgId = activeOrg?.id;

        const [existing, allRecords] = await Promise.all([
            storageService.getEmployees(orgId),
            storageService.getAll(orgId, 'offer'),
        ]);

        let changed = false;

        // Who is already here, by email, so an accepted offer is not added twice.
        // Nobody is archived for sharing an email: adding someone the registry
        // already holds is stopped where they are added (the form, the bulk
        // import), and a person is only ever moved to Ex-employees by choice.
        const seen = new Map();
        for (const emp of existing) {
            const key = (emp.email || '').toLowerCase();
            if (key && !seen.has(key)) seen.set(key, emp);
        }

        // An offer becomes an employee only once it has been accepted; a
        // draft or merely-sent offer is a candidate, not a colleague.
        const ACCEPTED = new Set(['signed', 'accepted']);
        const EMPLOYMENT_TYPE = {
            internship: 'intern', intern: 'intern',
            collaboration: 'contract', contract: 'contract',
            parttime: 'parttime', fulltime: 'fulltime',
        };
        try {
            for (const r of allRecords) {
                if (!ACCEPTED.has(r.status) || r.employee_synced) continue;
                const d = r.data || {};
                const name = r.issued_to || d.studentName || d.name || '';
                const email = (r.recipient_email || d.email || '').toLowerCase();
                if (!name || !email || seen.has(email)) continue;

                const empData = {
                    ...d, studentName: name, email,
                    phone: r.recipient_phone || d.phone || '',
                    role: r.role || d.role || '',
                    department: r.department || d.department || '',
                    offerType: EMPLOYMENT_TYPE[r.offer_type || d.offerType] || 'fulltime',
                    startDate: r.start_date || d.startDate || '',
                    endDate: r.end_date || d.endDate || '',
                    offer_doc_id: r.id, signed_at: r.signed_at || '',
                };
                const employee = await storageService.saveEmployee(empData, orgId);
                await orgStore.updateItem('records', r.id, {
                    employee_synced: true,
                    employee_id: employee?.id || r.employee_id || null,
                });
                seen.set(email, empData);
                changed = true;
            }
        } catch (err) {
            console.warn('[Employees] Failed to sync accepted offers:', err.message);
        }

        setEmployees(changed ? await storageService.getEmployees(orgId) : existing);
        setLoading(false);
    }, [activeOrg?.id]);

    useEffect(() => {
        if (activeOrg) { loadEmployees(); loadDepartments(); }
    }, [activeOrg, loadEmployees, loadDepartments]);

    const addSelf = async () => {
        if (!activeOrg || (ownerEmployee && ownerHasName)) return;
        setAddingSelf(true);
        try {
            const ownerName = activeOrg.owner_full_name || activeOrg.owner_name || 'Owner';
            await storageService.saveEmployee({
                ...(ownerEmployee || {}),
                studentName: ownerName,
                first_name: ownerName.split(' ')[0] || '',
                last_name: ownerName.split(' ').slice(1).join(' ') || '',
                email: activeOrg.company_email || '',
                role: activeOrg.owner_role || 'Founder',
                department: "Founder's Office",
                offerType: 'fulltime', is_owner: true,
            }, activeOrg.id);

            const depts = await storageService.getDepartments(activeOrg.id);
            if (!depts.some((d) => d.name === "Founder's Office")) {
                await storageService.saveDepartment({ name: "Founder's Office" }, activeOrg.id);
                loadDepartments();
            }
            loadEmployees();
        } catch (err) {
            console.error('Error adding self:', err);
        } finally {
            setAddingSelf(false);
        }
    };

    const remove = async (id) => {
        try {
            await storageService.deleteEmployee(id, activeOrg?.id, 'Removed from the employee registry');
            setSelected(null);
            loadEmployees();
        } catch (err) {
            alert('Error deleting employee: ' + err.message);
        }
    };

    // End: straight to Ex-Employees, the last working day as the exit date.
    const endEmployment = async (emp, { lastDay, reason }) => {
        try {
            await orgStore.removeItem('employees', emp.id, {
                exitedAt: lastDay, reason: (reason || '').trim() || 'Employment ended',
            });
            orgStore.refreshSection('ex_employees');
            setSelected(null);
            loadEmployees();
        } catch (err) {
            alert('Could not end the employment: ' + err.message);
        }
    };

    const deptRows = useMemo(() => departmentRows(employees, departments), [employees, departments]);

    const list = useMemo(() => {
        let l = employees;
        if (type === 'fulltime') l = l.filter((e) => e.offerType === 'fulltime');
        if (type === 'intern') l = l.filter((e) => e.offerType === 'internship' || e.offerType === 'intern');
        if (dept) l = l.filter((e) => e.department === dept);
        const q = query.trim().toLowerCase();
        if (q) {
            l = l.filter((e) => getDisplayName(e).toLowerCase().includes(q)
                || (e.role || '').toLowerCase().includes(q)
                || (e.department || '').toLowerCase().includes(q)
                || (e.email || '').toLowerCase().includes(q)
                || (e.employee_code || '').toLowerCase().includes(q));
        }
        return [...l].sort((a, b) => {
            if (sortBy === 'name_asc') return getDisplayName(a).localeCompare(getDisplayName(b));
            if (sortBy === 'name_desc') return getDisplayName(b).localeCompare(getDisplayName(a));
            if (sortBy === 'role') return (a.role || '').localeCompare(b.role || '');
            if (sortBy === 'dept') return (a.department || '').localeCompare(b.department || '');
            if (sortBy === 'date_desc') return byJoining(b, a);
            if (sortBy === 'date_asc') return byJoining(a, b);
            return 0;
        });
    }, [employees, query, sortBy, type, dept]);

    const counts = useMemo(() => ({
        all: employees.length,
        fulltime: employees.filter((e) => e.offerType === 'fulltime').length,
        intern: employees.filter((e) => e.offerType === 'internship' || e.offerType === 'intern').length,
        joined: employees.filter((e) => String(e.startDate || '').slice(0, 7) === String(thisMonth).slice(0, 7)).length,
        noDept: employees.filter((e) => !e.department).length,
    }), [employees, thisMonth]);

    // Monthly payroll and what is still to pay this month (One-time pay is left out).
    const payroll = useMemo(() => {
        const paid = employees.filter((e) => hasSalary(e) && e.paymentFrequency !== 'One-time' && (monthlySalary(e) || 0) > 0);
        const total = paid.reduce((s, e) => s + monthlySalary(e), 0);
        const due = paid.filter((e) => !paidNow[e.id]);
        return { canSee: employees.some(hasSalary), total, due: due.length, dueAmount: due.reduce((s, e) => s + monthlySalary(e), 0) };
    }, [employees, paidNow]);
    const canPay = (emp) => hasSalary(emp) && (monthlySalary(emp) || 0) > 0;

    if (editing) {
        return (
            <Page>
                <EmployeeForm employee={editing} onSuccess={() => { setEditing(null); loadEmployees(); loadDepartments(); }} onBack={() => { setEditing(null); loadDepartments(); }} />
            </Page>
        );
    }

    if (noticeFor) {
        return (
            <Page>
                <NoticeForm emp={noticeFor.emp} notice={noticeFor.notice}
                    onBack={() => { setSheetTab('payment'); setSelected(noticeFor.emp); setNoticeFor(null); }} />
            </Page>
        );
    }

    if (loading) return <Page><Loading>Loading the registry…</Loading></Page>;

    return (
        <Page>
            {/* The headline numbers first, then the filters right over the list they narrow. */}
            {employees.length > 0 && (
                <StatBand items={[
                    { label: 'On the team', value: counts.all, note: counts.joined ? `${counts.joined} joined in ${monthName(thisMonth)}` : `No one new in ${monthName(thisMonth)}` },
                    { label: 'Full-time', value: counts.fulltime, note: counts.all ? Number((counts.fulltime / counts.all) * 100).toFixed(2) + '% of the team' : undefined },
                    { label: 'Interns', value: counts.intern, note: counts.intern ? Number((counts.intern / counts.all) * 100).toFixed(2) + '% of the team' : 'None right now' },
                    { label: 'Departments', value: deptRows.length, note: counts.noDept ? `${counts.noDept} not in one yet` : 'Everyone is in one' },
                    ...(payroll.canSee ? [{
                        label: 'Monthly payroll', value: formatCurrency(payroll.total),
                        note: payroll.due ? `${payroll.due} to pay for ${monthName(thisMonth)} · ${formatCurrency(payroll.dueAmount)}` : `Everyone paid for ${monthName(thisMonth)}`,
                    }] : []),
                ]} />
            )}

            <Toolbar right={
                <Row gap={8}>
                    {/* The table's Columns button lands here, beside Departments and Add employee. */}
                    {view === 'table' && list.length > 0 && <span ref={setColSlot} style={{ display: 'inline-flex', alignItems: 'center' }} />}
                    <Btn onClick={() => setShowDepts((v) => !v)}>{showDepts ? 'Hide departments' : 'Departments'}</Btn>
                    <Btn primary onClick={() => navigate('/company/employees/new')}>Add employee</Btn>
                </Row>
            }>
                <Seg value={type} onChange={setType} options={[
                    { id: 'all', label: 'Everyone' },
                    { id: 'fulltime', label: 'Full-time' },
                    { id: 'intern', label: 'Interns' },
                ]} />
                <Search value={query} onChange={setQuery} placeholder="Search name, role, team, email…" />
                <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={{ width: 132, height: 29 }}>
                    <option value="date_desc">Latest Joined</option>
                    <option value="date_asc">Earliest Joined</option>
                    <option value="name_asc">Name A–Z</option>
                    <option value="name_desc">Name Z–A</option>
                    <option value="role">Role</option>
                    <option value="dept">Department</option>
                </Select>
                <Seg size="sm" value={view} onChange={setView} options={[
                    { id: 'table', label: 'Table' }, { id: 'cards', label: 'Cards' },
                ]} />
            </Toolbar>

            {ownerEmail && !ownerHasName && (
                <div style={{
                    display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
                    border: '1px solid ' + t.lineStrong, borderRadius: 10,
                    padding: '11px 13px', marginBottom: 12,
                }}>
                    <span style={{ fontSize: 12.5, color: t.dim, flex: 1, minWidth: 200 }}>
                        You are not in the registry yet. Adding yourself puts you on the org chart and in the team list.
                    </span>
                    <Btn onClick={addSelf} disabled={addingSelf}>{addingSelf ? 'Adding…' : 'Add me'}</Btn>
                </div>
            )}

            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: showDepts ? 'minmax(0,1fr) 268px' : '1fr', alignItems: 'start' }}>
                <div style={{ minWidth: 0 }}>
                    {dept && (
                        <Row gap={8} style={{ marginBottom: 10 }}>
                            <Muted>Filtered to</Muted>
                            <Btn size="sm" onClick={() => setDept(null)}>{dept} ×</Btn>
                        </Row>
                    )}

                    {list.length === 0 ? (
                        <Panel>
                            <Empty icon={Users} action={employees.length === 0 ? <Btn primary onClick={() => navigate('/company/employees/new')}>Add the first employee</Btn> : undefined}>
                                {employees.length === 0
                                    ? 'Nobody is on the team yet. Employees added here appear on the org chart, in attendance and in leave.'
                                    : 'No one matches those filters.'}
                            </Empty>
                        </Panel>
                    ) : view === 'table' ? (
                        <Table id="employees" pickerIn={colSlot} cols={[
                            { key: 'n', label: 'Name', always: true },
                            { key: 'id', label: 'Employee ID' },
                            { key: 'em', label: 'Email' },
                            { key: 'ph', label: 'Phone', def: false },
                            { key: 'r', label: 'Role' },
                            { key: 'd', label: 'Department' },
                            { key: 'sv', label: 'Supervisor', def: false },
                            { key: 'lo', label: 'Location', def: false },
                            { key: 't', label: 'Type' },
                            { key: 's', label: 'Joined' },
                            { key: 'e', label: 'Ends', def: false },
                            { key: 'pd', label: 'Paid', def: false },
                            ...(payroll.canSee ? [
                                { key: 'sal', label: 'Salary', align: 'right' },
                                { key: 'pm', label: 'This Month' },
                            ] : []),
                            { key: 'a', label: '', align: 'right', width: payroll.canSee ? 128 : 74, always: true },
                        ]}>
                            {(show) => list.map((emp) => {
                                const name = getDisplayName(emp);
                                const c = deptColor(emp.department, departments);
                                const dash = <span style={{ color: t.ghost }}>-</span>;
                                return (
                                    <Tr key={emp.id} onClick={() => setSelected(emp)} focus={`employee:${emp.id}`}>
                                        {show('n') && (
                                            <Td>
                                                <Row gap={9}>
                                                    <Avatar name={name} size={26} photo={<EmployeePhotoFill photoPath={emp.photo_path} />} />
                                                    {/* The name alone: the email has its own column. */}
                                                    <span style={{ minWidth: 0 }}>{name || '-'}</span>
                                                </Row>
                                            </Td>
                                        )}
                                        {show('id') && <Td muted nowrap>{emp.employee_code || '-'}</Td>}
                                        {show('em') && <Td muted nowrap>{emp.email || '-'}</Td>}
                                        {show('ph') && <Td muted nowrap>{emp.phone || '-'}</Td>}
                                        {show('r') && <Td muted nowrap>{emp.role || '-'}</Td>}
                                        {show('d') && (
                                            <Td nowrap>
                                                {emp.department ? (
                                                    <Row gap={7}>
                                                        <span style={{ width: 5, height: 5, borderRadius: '50%', background: c, flexShrink: 0 }} />
                                                        <span style={{ color: t.dim, fontSize: 12.5 }}>{emp.department}</span>
                                                    </Row>
                                                ) : dash}
                                            </Td>
                                        )}
                                        {show('sv') && <Td muted nowrap>{emp.supervisorName || '-'}</Td>}
                                        {show('lo') && <Td muted nowrap>{emp.location || '-'}</Td>}
                                        {show('t') && <Td muted nowrap>{TYPE_LABEL[emp.offerType] || '-'}</Td>}
                                        {show('s') && <Td muted nowrap>{emp.startDate ? fmtDate(emp.startDate) : '-'}</Td>}
                                        {show('e') && <Td muted nowrap>{emp.endDate ? fmtDate(emp.endDate) : '-'}</Td>}
                                        {show('pd') && <Td muted nowrap>{emp.isPaid === true || emp.isPaid === 'true' ? 'Paid' : emp.isPaid === false || emp.isPaid === 'false' ? 'Unpaid' : '-'}</Td>}
                                        {payroll.canSee && show('sal') && (
                                            <Td align="right" nowrap>{salaryLabel(emp) || dash}</Td>
                                        )}
                                        {payroll.canSee && show('pm') && (
                                            <Td nowrap>
                                                {!canPay(emp) ? dash
                                                    : paidNow[emp.id] ? <Status tone="up">Paid</Status>
                                                        : <Status tone="warn">Due</Status>}
                                            </Td>
                                        )}
                                        {show('a') && (
                                            <Td align="right">
                                                <Row gap={6} style={{ justifyContent: 'flex-end' }}>
                                                    {canPay(emp) && !paidNow[emp.id] && (
                                                        <Btn size="sm" variant="teal" onClick={(e) => { e.stopPropagation(); setPaying(emp); }}>Pay</Btn>
                                                    )}
                                                    <Btn size="sm" onClick={() => setSelected(emp)}>Open</Btn>
                                                </Row>
                                            </Td>
                                        )}
                                    </Tr>
                                );
                            })}
                        </Table>
                    ) : (
                        <Grid min={228}>
                            {list.map((emp) => {
                                const name = getDisplayName(emp);
                                const c = deptColor(emp.department, departments);
                                return (
                                    <button key={emp.id} type="button" onClick={() => setSelected(emp)}
                                        className="edge-tr" data-focus={`employee:${emp.id}`}
                                        style={{
                                            display: 'block', textAlign: 'left', cursor: 'pointer',
                                            border: '1px solid ' + t.line, borderRadius: 10, padding: 13,
                                            background: t.panel, fontFamily: MONO, color: t.text,
                                        }}>
                                        <Row gap={10} style={{ marginBottom: 11 }}>
                                            <Avatar name={name} size={34} photo={<EmployeePhotoFill photoPath={emp.photo_path} />} />
                                            <span style={{ minWidth: 0, flex: 1 }}>
                                                <span style={{ display: 'block', fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name || '-'}</span>
                                                <span style={{ display: 'block', fontSize: 11, color: t.faint, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{emp.role || 'No role'}</span>
                                            </span>
                                        </Row>
                                        <div style={{ borderTop: '1px solid ' + t.lineSoft, paddingTop: 9, display: 'flex', alignItems: 'center', gap: 8 }}>
                                            {emp.department ? (
                                                <>
                                                    <span style={{ width: 5, height: 5, borderRadius: '50%', background: c, flexShrink: 0 }} />
                                                    <span style={{ fontSize: 11, color: t.faint, letterSpacing: '0.05em', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                        {emp.department.toUpperCase()}
                                                    </span>
                                                </>
                                            ) : <span style={{ flex: 1 }} />}
                                            <span style={{ fontSize: 11, color: t.ghost }}>{TYPE_LABEL[emp.offerType] || ''}</span>
                                        </div>
                                    </button>
                                );
                            })}
                        </Grid>
                    )}
                </div>

                {showDepts && (
                    <DepartmentsPanel rows={deptRows} total={employees.length} orgId={activeOrg?.id}
                        onChanged={loadDepartments} active={dept}
                        onPick={(name) => setDept(dept === name ? null : name)} />
                )}
            </div>

            {selected && (
                <Detail
                    emp={selected} orgId={activeOrg?.id} org={activeOrg}
                    departments={deptRows} currentUserEmail={user?.email}
                    onClose={() => { setSelected(null); setSheetTab('overview'); }}
                    initialTab={sheetTab}
                    onEnd={(x) => endEmployment(selected, x)}
                    onNotice={(notice) => { setNoticeFor({ emp: selected, notice }); setSelected(null); }}
                    onDelete={remove}
                    onEdit={() => { setEditing(selected); setSelected(null); }}
                    onPay={canPay(selected) ? () => { setPaying(selected); setSelected(null); } : undefined}
                    canSeePay={payroll.canSee || ['owner', 'admin'].includes(orgStore.getRole())}
                />
            )}

            {paying && (
                <PaySalaryPanel emp={paying} orgId={activeOrg?.id} onClose={() => setPaying(null)} />
            )}
        </Page>
    );
}

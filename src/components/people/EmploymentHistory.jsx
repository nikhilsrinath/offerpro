// EmploymentHistory: every time someone worked here (employment_stints, 0123),
// on the Overview tab of their sheet. Someone who left and joined again keeps
// one record; each stint is a row here, with its dates, role and why it ended.
//
// The latest stint is the employee record itself: the database keeps its
// start in step with Date of Joining and, once they have left, its end with
// the exit date. Earlier stints are history: add the ones from before this
// record was kept, and correct them here.
import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { orgStore } from '../../services/orgStore';
import { confirmDialog } from '../../services/confirm';
import { useToast } from '../shared/Toast';
import { useSection } from '../financial/financeHooks';
import { Panel, Btn, Row, Status, Modal, Field, Input, Select, Textarea, Grid } from '../ui/edge';
import { useT, fmtDate } from '../ui/edgeUtils';
import { stintsFor, stintLabel, servedLabel } from '../../shared/employment';

const BLANK = { started_on: '', ended_on: '', role: '', department_id: '', exit_reason: '' };

export default function EmploymentHistory({ emp, former = false }) {
    const t = useT();
    const toast = useToast();
    const all = useSection('employment_stints');
    const departments = useSection('departments');
    const stints = useMemo(() => stintsFor(all, emp), [all, emp]);
    const latest = stints[stints.length - 1];
    // The same access as people themselves (0123: the employees permission).
    const canWrite = orgStore.can('employees', 'create') && orgStore.can('employees', 'edit');
    const canDelete = orgStore.can('employees', 'delete');
    // Until the database has their stints (a record it has not reached yet),
    // there is nothing here to edit.
    const loaded = stints.length > 0 && !stints[0].synthetic;

    const [form, setForm] = useState(null);   // { id?, ...fields }
    const [busy, setBusy] = useState(false);
    const editingLatest = !!form?.id && form.id === latest?.id;
    // The current stint ends with End Employment, not here.
    const endLocked = editingLatest && !former;
    const deptName = (id) => departments.find((d) => d.id === id)?.name;

    const open = (s) => setForm(s ? {
        id: s.id, started_on: s.started_on || '', ended_on: s.ended_on || '', role: s.role || '',
        department_id: s.department_id || '', exit_reason: s.exit_reason || '',
    } : { ...BLANK, role: emp.role || '', department_id: emp.department_id || '' });

    const problem = !form ? null
        : !form.started_on ? 'Add the date they joined.'
            : !endLocked && !form.ended_on ? 'Add the date they left.'
                : form.ended_on && form.ended_on < form.started_on ? 'They cannot leave before they joined.'
                    : null;

    const save = async () => {
        if (problem) return;
        setBusy(true);
        const data = {
            employee_id: emp.id, started_on: form.started_on,
            ended_on: endLocked ? null : form.ended_on, role: form.role,
            department_id: form.department_id || null, exit_reason: endLocked ? '' : form.exit_reason,
        };
        try {
            if (form.id) await orgStore.updateItem('employment_stints', form.id, data);
            else await orgStore.addItem('employment_stints', data);
            // The latest stint is their record: its dates may have moved Date of Joining or the exit.
            if (editingLatest) await orgStore.refreshSection(former ? 'ex_employees' : 'employees').catch(() => {});
            setForm(null);
            toast('Employment history saved', 'success');
        } catch (err) {
            toast(err.message || 'Could not save it', 'error');
        } finally {
            setBusy(false);
        }
    };

    const remove = async (s) => {
        if (!(await confirmDialog({
            title: 'Delete employment',
            message: `Delete their employment from ${fmtDate(s.started_on)} to ${fmtDate(s.ended_on)} from the history? Payments made in it stay in the ledger.`,
            confirmLabel: 'Delete', tone: 'danger',
        }))) return;
        try {
            await orgStore.removeItem('employment_stints', s.id);
            toast('Removed from the history', 'success');
        } catch (err) {
            toast(err.message || 'Could not delete it', 'error');
        }
    };

    const total = servedLabel(stints);
    const note = stints.length > 1 ? `${stints.length} stints · ${total} in all` : total ? `${total}` : undefined;

    return (
        <Panel title="Employment History" note={note} pad={14}
            actions={canWrite && loaded && <Btn onClick={() => open(null)}><Plus size={13} /> Add Earlier Employment</Btn>}>
            {stints.length === 0 ? (
                <div style={{ fontSize: 12.5, color: t.faint, lineHeight: 1.6 }}>No date of joining yet. Set it with Edit Details.</div>
            ) : [...stints].reverse().map((s, i) => {
                const current = !s.ended_on;
                const isLatest = s === latest;
                const dept = deptName(s.department_id);
                return (
                    <div key={s.id || 'record'} style={{
                        display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0',
                        borderTop: i ? '1px solid ' + t.lineSoft : 'none',
                    }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, color: t.text }}>
                                {fmtDate(s.started_on)} – {current ? 'Present' : fmtDate(s.ended_on)}
                                <span style={{ color: t.faint }}> · {stintLabel(s)}</span>
                            </div>
                            <div style={{ fontSize: 11.5, color: t.faint, marginTop: 2 }}>
                                {[s.role, dept, !current && (s.exit_reason ? `Left: ${s.exit_reason}` : 'Left')].filter(Boolean).join(' · ') || '-'}
                            </div>
                        </div>
                        {current && <Status tone="up">Current</Status>}
                        {canWrite && loaded && (
                            <Row gap={6}>
                                <Btn size="sm" onClick={() => open(s)} aria-label={`Edit the employment from ${fmtDate(s.started_on)}`}>
                                    <Pencil size={12} /> Edit
                                </Btn>
                                {canDelete && !isLatest && (
                                    <Btn size="sm" onClick={() => remove(s)} title="Delete" aria-label={`Delete the employment from ${fmtDate(s.started_on)}`}>
                                        <Trash2 size={12} />
                                    </Btn>
                                )}
                            </Row>
                        )}
                    </div>
                );
            })}

            {form && (
                <Modal open onClose={() => setForm(null)} title={form.id ? 'Edit employment' : 'Add earlier employment'}
                    note={editingLatest
                        ? (former ? 'Their latest employment: these dates are also their Date of Joining and exit date'
                            : 'Their current employment: Joined On is also their Date of Joining')
                        : 'A time they worked here before'}
                    footer={(
                        <>
                            <Btn onClick={() => setForm(null)}>Cancel</Btn>
                            <Btn primary onClick={save} disabled={busy || !!problem} title={problem || undefined}>
                                {busy ? 'Saving…' : 'Save'}
                            </Btn>
                        </>
                    )}>
                    <Grid min={200} gap={12}>
                        <Field required label="Joined On">
                            <Input type="date" value={form.started_on} onChange={(e) => setForm({ ...form, started_on: e.target.value })} />
                        </Field>
                        <Field required={!endLocked} label="Left On" hint={endLocked ? 'Still here: use End Employment when they leave' : undefined}>
                            <Input type="date" value={endLocked ? '' : form.ended_on} disabled={endLocked}
                                onChange={(e) => setForm({ ...form, ended_on: e.target.value })} />
                        </Field>
                        <Field label="Role">
                            <Input value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} placeholder="Digital Marketer" />
                        </Field>
                        <Field label="Department">
                            <Select value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })}>
                                <option value="">None</option>
                                {departments.filter((d) => d.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                            </Select>
                        </Field>
                        {!endLocked && (
                            <Field label="Reason for Leaving" wide>
                                <Textarea value={form.exit_reason} onChange={(e) => setForm({ ...form, exit_reason: e.target.value })}
                                    placeholder="Resigned, contract ended …" />
                            </Field>
                        )}
                    </Grid>
                    {problem && (form.started_on || form.ended_on) && (
                        <div style={{ fontSize: 12, color: t.faint, marginTop: 12 }}>{problem}</div>
                    )}
                </Modal>
            )}
        </Panel>
    );
}

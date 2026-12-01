// orgStore.js: org-scoped data layer over Supabase.
//
// The public API is unchanged from the Firebase version on purpose: there are
// ~88 call sites across 20 files, and they only ever touch these methods. Keep
// the signatures and the rest of the app needs no edits.
//
// Two properties of the old design are deliberately preserved:
//   1. getSection/getItem/getProfile are SYNCHRONOUS reads of an in-memory
//      cache. load(orgId) hydrates every section in one batch up front.
//   2. A localStorage mirror gives instant paint on reload. It is now only a
//      cache: never a pending-write buffer, since there is one authoritative
//      store instead of two disagreeing ones.
//
// What the app calls a "section" is a Postgres table. Sections keep their old
// names and their old field names; the adapters below translate at the
// boundary. The mappings are lifted from scripts/migrate/02-transform.js.
import { supabase } from '../lib/supabase';
import {
  finDocToRow as finDocToRowShared, lineItemRows, scrubSnapshot as scrubShared, financialDocFromRow,
} from '../shared/finDocs.js';
import { IMAGE_KINDS, resolveImageUrl } from './imageUploadService';
import { loadMyPermissions as loadEffectivePermissions } from './permissionService';
import { baseCurrency } from '../shared/currency.js';
import { isReceiptShare, linkedEntryOf, receiptNote } from '../shared/invoiceReceipt.js';

let _orgId = null;
let _cache = {};
let _loaded = false;
let _channels = [];
// Every listener gets its own channel. supabase.channel(name) returns the
// existing channel when the name is taken, and adding postgres_changes to an
// already-subscribed channel throws, which is what two components listening
// to the same section on one page (ProjectDetail + a tab) used to hit.
let _channelSeq = 0;

const LS_KEY = (orgId) => `edgeos_org_${orgId}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

const nn = (v) => (v === undefined || v === '' ? null : v);
const bool = (v, dflt = false) => (v === undefined || v === null ? dflt : v === true || v === 'Yes' || v === 'true');
const num = (v, dflt = null) => (v === undefined || v === '' || v === null ? dflt : Number(v));
const date = (v) => (v ? String(v).slice(0, 10) : null);
const nowIso = () => new Date().toISOString();

const jsonList = (v) => (Array.isArray(v) ? v : []);
// 0106: company details a connector found. Undefined, not null, when there are
// none, so a save from a screen whose cache predates a lookup never wipes one.
const jsonObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : undefined);

/** Only the keys the caller actually set, each through its converter. */
function optional(item, converters) {
  const out = {};
  for (const [k, fn] of Object.entries(converters)) if (item[k] !== undefined) out[k] = fn(item[k]);
  return out;
}

// 0078's belongs_to: anything but 'internal' is general.
const belongsTo = (v) => (v === 'internal' ? 'internal' : 'general');

function stripNulls(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) if (v !== undefined) out[k] = v;
  return out;
}

// ─── Section registry ─────────────────────────────────────────────────────────
//
// `table`      Postgres table
// `filter`     extra PostgREST filter applied on load
// `fromRow`    row  -> app-shaped item (old Firebase field names)
// `toRow`      item -> row
// `order`      load ordering

const EMPLOYMENT_TYPES = ['fulltime', 'intern', 'contract', 'parttime'];

// department name <-> id, resolved against the already-hydrated cache.
function deptIdByName(name) {
  if (!name) return null;
  const target = String(name).trim().toLowerCase();
  const found = Object.values(_cache.departments || {}).find(
    (d) => String(d.name || '').trim().toLowerCase() === target
  );
  return found ? found.id : null;
}
function deptNameById(id) {
  if (!id) return '';
  return (_cache.departments || {})[id]?.name || '';
}

const SECTIONS = {
  departments: {
    table: 'departments',
    order: 'name',
    fromRow: (r) => ({ id: r.id, name: r.name, created_at: r.created_at }),
    toRow: (i) => ({ name: i.name }),
  },

  // employees and ex_employees are two windows onto one table. Firebase deleted
  // the row from `employees` and re-inserted it into `ex_employees` under the
  // same key, orphaning every task and document that pointed at it; here an exit
  // is just `exited_at` being set, and the id never changes.
  employees: {
    table: 'employees',
    filter: (q) => q.is('exited_at', null),
    order: 'created_at',
    fromRow: employeeFromRow,
    toRow: employeeToRow,
  },
  ex_employees: {
    table: 'employees',
    filter: (q) => q.not('exited_at', 'is', null),
    order: 'exited_at',
    fromRow: employeeFromRow,
    // The caller's exit date wins over "now": archiving someone whose last
    // working day was last Friday must record last Friday. The old version
    // stamped nowIso() unconditionally and dropped `terminated_at` entirely,
    // so the date the UI passed in never reached the database.
    toRow: (i) => ({
      ...employeeToRow(i),
      exited_at: i.exited_at || i.terminated_at || i.termination_date || nowIso(),
      exit_reason: nn(i.exit_reason),
    }),
  },

  // The UI has always spelled the middle state 'in-progress'; the task_status
  // enum spells it 'in_progress'. Without the translation every move to
  // "In progress" was refused by the database.
  //
  // projectId / milestoneId (0050): null is a "General" task, which is every
  // task that existed before Projects.
  //
  // parentId / startDate / progress (0072) place a task in its project's work
  // breakdown and on the Gantt chart. They stay undefined. And so are never
  // sent: against a database without those columns, so task writes keep
  // working until 0072 is applied.
  //
  // important (0077) is set by an owner or admin and puts an open task under
  // "Needs attention" on the project dashboards. Same rule: undefined, and
  // never sent, until the column exists. important_at / important_by are
  // stamped by the database and only read.
  tasks: {
    table: 'tasks',
    order: 'position',
    fromRow: (r) => ({
      id: r.id, title: r.title, description: r.description,
      status: r.status === 'in_progress' ? 'in-progress' : r.status, priority: r.priority,
      assignedTo: r.assignee_id, assignedName: r.assignee_label,
      deadline: r.deadline, notes: r.notes,
      follow_up_sent_at: r.follow_up_sent_at, position: r.position,
      projectId: r.project_id || null, milestoneId: r.milestone_id || null,
      parentId: 'parent_id' in r ? r.parent_id || null : undefined,
      startDate: 'start_date' in r ? r.start_date || null : undefined,
      progress: 'progress' in r ? r.progress ?? 0 : undefined,
      important: 'important' in r ? !!r.important : undefined,
      importantAt: r.important_at || null,
      created_at: r.created_at, createdAt: r.created_at,
    }),
    toRow: (i) => ({
      title: i.title || 'Untitled', description: nn(i.description),
      status: i.status === 'in-progress' ? 'in_progress' : (i.status || 'pending'),
      priority: i.priority || 'medium',
      assignee_id: nn(i.assignedTo), assignee_label: nn(i.assignedName),
      deadline: date(i.deadline), notes: nn(i.notes),
      follow_up_sent_at: nn(i.follow_up_sent_at),
      position: num(i.position, 0),
      project_id: nn(i.projectId), milestone_id: nn(i.milestoneId),
      parent_id: i.parentId === undefined ? undefined : i.parentId || null,
      start_date: i.startDate === undefined ? undefined : date(i.startDate),
      progress: i.progress === undefined ? undefined : Math.max(0, Math.min(100, Math.round(num(i.progress, 0)))),
      important: i.important === undefined ? undefined : !!i.important,
    }),
  },

  // Precedence links between two tasks of a project (0072): FS, SS, FF or SF
  // with a lag in days. project_id is stamped by the database.
  task_dependencies: {
    table: 'task_dependencies',
    order: 'created_at',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, predecessor_id: r.predecessor_id, successor_id: r.successor_id,
      kind: r.kind, lag_days: r.lag_days ?? 0, created_at: r.created_at,
    }),
    toRow: (i) => ({
      predecessor_id: i.predecessor_id, successor_id: i.successor_id,
      kind: i.kind || 'FS', lag_days: Math.round(num(i.lag_days, 0)),
    }),
  },

  // ── Projects (0044–0052) ──────────────────────────────────────────────────
  // code, closed_at/closed_by and manager_employee_id are owned by the
  // database (numbered, stamped on close, derived from the manager
  // membership), so toRow never sends them.
  projects: {
    table: 'projects',
    order: 'created_at',
    orderDesc: true,
    fromRow: (r) => ({
      id: r.id, code: r.code, name: r.name, description: r.description || '',
      client_id: r.client_id || null, status: r.status, billing_type: r.billing_type,
      currency: r.currency || 'INR',
      contract_value: Number(r.contract_value) || 0,
      budget_labour: Number(r.budget_labour) || 0,
      budget_vendor: Number(r.budget_vendor) || 0,
      budget_other: Number(r.budget_other) || 0,
      other_budgets: Array.isArray(r.other_budgets) ? r.other_budgets : [],
      delivery_method: r.delivery_method || null,
      start_date: r.start_date, target_end_date: r.target_end_date, actual_end_date: r.actual_end_date,
      manager_employee_id: r.manager_employee_id || null,
      source_quotation_id: r.source_quotation_id || null,
      source_client_stage: r.source_client_stage || null,
      tags: r.tags || [],
      cost_method: r.cost_method || 'allocation',
      // 0119: whether the project shows Social; undefined on a database without it.
      ...('social_enabled' in r ? { social_enabled: r.social_enabled !== false } : {}),
      closed_at: r.closed_at, closed_by: r.closed_by, archived_at: r.archived_at,
      created_by: r.created_by, created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      name: (i.name || '').trim() || 'Untitled project',
      description: nn(i.description),
      client_id: nn(i.client_id),
      status: i.status || 'planned',
      billing_type: i.billing_type || 'fixed_price',
      currency: (i.currency || baseCurrency()).slice(0, 3).toUpperCase(),
      contract_value: num(i.contract_value, 0),
      budget_labour: num(i.budget_labour, 0),
      budget_vendor: num(i.budget_vendor, 0),
      budget_other: num(i.budget_other, 0),
      // 0081: only sent when there is one, so a database without it still saves.
      ...(Array.isArray(i.other_budgets) && i.other_budgets.length ? { other_budgets: i.other_budgets } : {}),
      // 0083: likewise only when chosen, or '' when the form cleared it.
      ...(['waterfall', 'agile', 'hybrid'].includes(i.delivery_method) ? { delivery_method: i.delivery_method }
        : i.delivery_method === '' ? { delivery_method: null } : {}),
      start_date: date(i.start_date), target_end_date: date(i.target_end_date),
      actual_end_date: date(i.actual_end_date),
      source_quotation_id: nn(i.source_quotation_id),
      source_client_stage: nn(i.source_client_stage),
      tags: Array.isArray(i.tags) ? i.tags.filter(Boolean) : [],
      cost_method: i.cost_method === 'timesheet' ? 'timesheet' : 'allocation',
      // 0119: only sent when known, so a database without the column still saves.
      ...(typeof i.social_enabled === 'boolean' ? { social_enabled: i.social_enabled } : {}),
      archived_at: nn(i.archived_at),
    }),
  },

  // Hours (0059). RLS returns the caller's own rows, their projects' rows if
  // they manage them, or everyone's with timesheets.view. approved/rejected
  // are written only by decide_timesheets(), so toRow never sends them.
  timesheet_entries: {
    table: 'timesheet_entries',
    order: 'work_date',
    fromRow: (r) => ({
      id: r.id, employee_id: r.employee_id, project_id: r.project_id, task_id: r.task_id || null,
      work_date: r.work_date, minutes: Number(r.minutes) || 0, note: r.note || '',
      billable: r.billable !== false, status: r.status, approved_by: r.approved_by,
      approved_at: r.approved_at, decision_note: r.decision_note || '', invoice_id: r.invoice_id || null,
      created_at: r.created_at,
    }),
    toRow: (i) => ({
      employee_id: i.employee_id, project_id: i.project_id, task_id: nn(i.task_id),
      work_date: date(i.work_date), minutes: Math.round(num(i.minutes, 0)), note: nn(i.note),
      billable: bool(i.billable, true),
      status: i.status === 'submitted' ? 'submitted' : 'draft',
    }),
  },

  project_members: {
    table: 'project_members',
    order: 'start_date',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, employee_id: r.employee_id, role: r.role,
      role_title: r.role_title || '',
      allocation_pct: Number(r.allocation_pct) || 0,
      start_date: r.start_date, end_date: r.end_date,
      bill_rate: r.bill_rate == null ? null : Number(r.bill_rate),
      created_at: r.created_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, employee_id: i.employee_id, role: i.role || 'member',
      // 0081: only sent when typed, or when it is being cleared (null).
      ...(i.role_title && i.role_title.trim() ? { role_title: i.role_title.trim() } : i.role_title === null ? { role_title: null } : {}),
      allocation_pct: num(i.allocation_pct, 100),
      start_date: date(i.start_date) || date(nowIso()), end_date: date(i.end_date),
      bill_rate: i.bill_rate === '' || i.bill_rate == null ? null : num(i.bill_rate),
    }),
  },

  // The RACI matrix (0073): its rows, and one letter per person per row.
  // A cell's project_id is stamped by the database from its row.
  project_raci_items: {
    table: 'project_raci_items',
    order: 'position',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, title: r.title, kind: r.kind || 'task',
      task_id: r.task_id || null, milestone_id: r.milestone_id || null,
      parent_id: r.parent_id || null,
      position: r.position ?? 0, created_at: r.created_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, title: String(i.title || '').trim(),
      kind: ['task', 'deliverable', 'milestone'].includes(i.kind) ? i.kind : 'task',
      task_id: nn(i.task_id), milestone_id: nn(i.milestone_id),
      // 0083: only sent for a row under a deliverable.
      ...(i.parent_id ? { parent_id: i.parent_id } : {}),
      position: Math.round(num(i.position, 0)),
    }),
  },
  project_raci_assignments: {
    table: 'project_raci_assignments',
    order: 'created_at',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, item_id: r.item_id, employee_id: r.employee_id, role: r.role,
    }),
    toRow: (i) => ({
      item_id: i.item_id, employee_id: i.employee_id, role: i.role,
    }),
  },

  // ── Client, vendor and document management (0074) ─────────────────────────
  // The project's clients besides projects.client_id, and its vendors.
  project_clients: {
    table: 'project_clients',
    order: 'created_at',
    fromRow: (r) => ({ id: r.id, project_id: r.project_id, client_id: r.client_id, created_at: r.created_at }),
    toRow: (i) => ({ project_id: i.project_id, client_id: i.client_id }),
  },
  project_vendors: {
    table: 'project_vendors',
    order: 'created_at',
    fromRow: (r) => ({ id: r.id, project_id: r.project_id, vendor_id: r.vendor_id, scope: r.scope || '', created_at: r.created_at }),
    toRow: (i) => ({ project_id: i.project_id, vendor_id: i.vendor_id, scope: nn(i.scope) }),
  },
  // Owner/admin by default (vendor_banking); nobody else even asks.
  vendor_bank_accounts: {
    table: 'vendor_bank_accounts',
    order: 'created_at',
    requires: ['vendor_banking', 'view'],
    fromRow: (r) => ({
      id: r.id, vendor_id: r.vendor_id, account_name: r.account_name || '', account_number: r.account_number || '',
      bank_name: r.bank_name || '', ifsc: r.ifsc || '', swift: r.swift || '',
    }),
    toRow: (i) => ({
      vendor_id: i.vendor_id, account_name: nn(i.account_name), account_number: nn(i.account_number),
      bank_name: nn(i.bank_name), ifsc: nn((i.ifsc || '').trim().toUpperCase()), swift: nn((i.swift || '').trim().toUpperCase()),
    }),
  },
  client_channels: {
    table: 'client_channels',
    order: 'created_at',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, client_id: r.client_id, channel: r.channel,
      contact_name: r.contact_name || '', detail: r.detail || '', preferred: !!r.preferred, notes: r.notes || '',
    }),
    toRow: (i) => ({
      project_id: i.project_id, client_id: i.client_id, channel: i.channel,
      contact_name: nn(i.contact_name), detail: nn(i.detail), preferred: bool(i.preferred), notes: nn(i.notes),
    }),
  },
  client_communications: {
    table: 'client_communications',
    order: 'occurred_at',
    orderDesc: true,
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, client_id: r.client_id || null, occurred_at: r.occurred_at,
      channel: r.channel, subject: r.subject, summary: r.summary || '', participants: r.participants || [],
      contact_name: r.contact_name || '', channel_other: r.channel_other || '',
      logged_by: r.logged_by || null, created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, client_id: nn(i.client_id), occurred_at: i.occurred_at || nowIso(),
      channel: i.channel, subject: String(i.subject || '').trim(), summary: nn(i.summary),
      participants: jsonList(i.participants).map((x) => String(x).trim()).filter(Boolean),
      contact_name: nn(i.contact_name),
      // Only sent when filled, so saving still works before migration 0085.
      ...(i.channel === 'other' && nn(i.channel_other) ? { channel_other: nn(i.channel_other) } : {}),
    }),
  },
  client_approvals: {
    table: 'client_approvals',
    order: 'sent_on',
    orderDesc: true,
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, client_id: r.client_id || null, item_name: r.item_name,
      item_type: r.item_type, item_type_other: r.item_type_other || '', file_id: r.file_id || null, milestone_id: r.milestone_id || null,
      sent_on: r.sent_on, sent_by: r.sent_by || null, status: r.status, client_remarks: r.client_remarks || '',
      responded_on: r.responded_on || null, contact_name: r.contact_name || '', created_by: r.created_by,
      created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, client_id: nn(i.client_id), item_name: String(i.item_name || '').trim(),
      item_type: i.item_type || 'document', file_id: nn(i.file_id), milestone_id: nn(i.milestone_id),
      sent_on: date(i.sent_on) || date(nowIso()), sent_by: nn(i.sent_by), status: i.status || 'pending',
      client_remarks: nn(i.client_remarks), responded_on: date(i.responded_on), contact_name: nn(i.contact_name),
      ...(i.item_type === 'other' && nn(i.item_type_other) ? { item_type_other: nn(i.item_type_other) } : {}),
    }),
  },
  project_folders: {
    table: 'project_folders',
    order: 'name',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, parent_id: r.parent_id || null, name: r.name,
      visible_roles: r.visible_roles || null, created_by: r.created_by, created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, parent_id: nn(i.parent_id), name: String(i.name || '').trim(),
      visible_roles: Array.isArray(i.visible_roles) && i.visible_roles.length ? i.visible_roles : null,
    }),
  },
  project_files: {
    table: 'project_files',
    order: 'name',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, folder_id: r.folder_id || null, name: r.name, tags: r.tags || [],
      visible_roles: r.visible_roles || null, link_type: r.link_type || null, link_id: r.link_id || null,
      version: r.version, storage_path: r.storage_path, size_bytes: Number(r.size_bytes) || 0,
      mime_type: r.mime_type || '', created_by: r.created_by, updated_by: r.updated_by,
      created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, folder_id: nn(i.folder_id), name: String(i.name || '').trim(),
      tags: jsonList(i.tags).map((x) => String(x).trim().toLowerCase()).filter(Boolean),
      visible_roles: Array.isArray(i.visible_roles) && i.visible_roles.length ? i.visible_roles : null,
      link_type: nn(i.link_type), link_id: nn(i.link_id),
      version: Math.max(1, Math.round(num(i.version, 1))), storage_path: i.storage_path,
      size_bytes: Math.round(num(i.size_bytes, 0)), mime_type: nn(i.mime_type),
    }),
  },
  project_file_versions: {
    table: 'project_file_versions',
    order: 'version',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, file_id: r.file_id, version: r.version, storage_path: r.storage_path,
      size_bytes: Number(r.size_bytes) || 0, mime_type: r.mime_type || '', note: r.note || '',
      uploaded_by: r.uploaded_by, created_at: r.created_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, file_id: i.file_id, version: Math.round(num(i.version, 1)),
      storage_path: i.storage_path, size_bytes: Math.round(num(i.size_bytes, 0)),
      mime_type: nn(i.mime_type), note: nn(i.note),
    }),
  },
  project_templates: {
    table: 'project_templates',
    order: 'name',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, name: r.name, category: r.category, body_html: r.body_html || '',
      file_path: r.file_path || null, file_name: r.file_name || '', created_by: r.created_by,
      // 0084, present only when the database has the columns.
      ...('letterhead' in r ? { type_label: r.type_label || '', letterhead: !!r.letterhead } : {}),
      created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, name: String(i.name || '').trim(), category: i.category || 'other',
      body_html: nn(i.body_html), file_path: nn(i.file_path), file_name: nn(i.file_name),
      // 0084: only sent when the caller sets them, so uploads keep working before it lands.
      ...('letterhead' in i ? {
        letterhead: !!i.letterhead,
        type_label: i.category === 'other' ? nn(String(i.type_label || '').trim().slice(0, 60)) : null,
      } : {}),
    }),
  },

  // billing_amount is derived from billing_pct × contract value when a
  // percentage is set, and status 'invoiced' only arrives with an invoice_id
  // (0047). Both are still sent: the guard recomputes one and checks the other.
  project_milestones: {
    table: 'project_milestones',
    order: 'sort_order',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, title: r.title, description: r.description || '',
      due_date: r.due_date, sort_order: r.sort_order, status: r.status,
      billing_pct: r.billing_pct == null ? null : Number(r.billing_pct),
      billing_amount: r.billing_amount == null ? null : Number(r.billing_amount),
      invoice_id: r.invoice_id || null, completed_at: r.completed_at, created_at: r.created_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, title: (i.title || '').trim() || 'Milestone',
      description: nn(i.description), due_date: date(i.due_date),
      sort_order: num(i.sort_order, 0), status: i.status || 'pending',
      billing_pct: i.billing_pct === '' || i.billing_pct == null ? null : num(i.billing_pct),
      billing_amount: i.billing_amount === '' || i.billing_amount == null ? null : num(i.billing_amount),
      invoice_id: nn(i.invoice_id),
    }),
  },

  // Pay history (0121): one row per change in someone's pay, from the date it
  // takes effect until the next. Owner/admin only under RLS, as pay is; anyone
  // else reads none. The database keeps employee_compensation (the pay now)
  // in step with it.
  pay_revisions: {
    table: 'employee_pay_revisions',
    order: 'effective_from',
    fromRow: (r) => ({
      id: r.id, employee_id: r.employee_id, effective_from: r.effective_from,
      amount: Number(r.amount) || 0, note: r.note || '', created_at: r.created_at,
    }),
    toRow: (i) => ({
      employee_id: i.employee_id, effective_from: date(i.effective_from),
      amount: num(i.amount, 0), note: nn(String(i.note || '').trim()),
    }),
  },

  // Employment stints (0123): each time someone worked here, from when to
  // when (an open one is now). The database keeps the latest in step with
  // the employee record (start_date, exited_at) in both directions.
  employment_stints: {
    table: 'employment_stints',
    order: 'started_on',
    fromRow: (r) => ({
      id: r.id, employee_id: r.employee_id, started_on: r.started_on, ended_on: r.ended_on || null,
      exit_reason: r.exit_reason || '', role: r.role || '', department_id: r.department_id || null,
      note: r.note || '', created_at: r.created_at,
    }),
    toRow: (i) => ({
      employee_id: i.employee_id, started_on: date(i.started_on), ended_on: date(i.ended_on),
      exit_reason: nn(String(i.exit_reason || '').trim()), role: nn(String(i.role || '').trim()),
      department_id: nn(i.department_id), note: nn(String(i.note || '').trim()),
    }),
  },

  // Social (0119): a project's content calendar, campaigns, launches,
  // competitors and monthly figures. Shapes and validation: socialModel.js.
  social_posts: {
    table: 'social_posts',
    order: 'scheduled_at',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, title: r.title, caption: r.caption || '',
      platforms: jsonList(r.platforms), scheduled_at: r.scheduled_at || null, status: r.status,
      owner_id: r.owner_id || null, campaign_id: r.campaign_id || null, pillar: r.pillar || '',
      asset_links: jsonList(r.asset_links), post_url: r.post_url || '', notes: r.notes || '',
      published_at: r.published_at || null, created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, title: String(i.title || '').trim() || 'Untitled post',
      caption: nn(i.caption), platforms: jsonList(i.platforms), scheduled_at: nn(i.scheduled_at),
      status: i.status || 'idea', owner_id: nn(i.owner_id), campaign_id: nn(i.campaign_id),
      pillar: nn(String(i.pillar || '').trim()), asset_links: jsonList(i.asset_links).filter(Boolean),
      post_url: nn(String(i.post_url || '').trim()), notes: nn(i.notes),
    }),
  },
  social_campaigns: {
    table: 'social_campaigns',
    order: 'start_date',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, name: r.name, kind: r.kind, paid: !!r.paid,
      objective: r.objective || '', status: r.status, start_date: r.start_date, end_date: r.end_date,
      owner_id: r.owner_id || null, launch_id: r.launch_id || null,
      budget: r.budget == null ? null : Number(r.budget), spent: r.spent == null ? null : Number(r.spent),
      currency: r.currency || null,
      target_leads: r.target_leads, leads: r.leads, target_reach: r.target_reach, reach: r.reach,
      notes: r.notes || '', created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, name: String(i.name || '').trim() || 'Untitled campaign',
      kind: i.kind || 'social', paid: !!i.paid, objective: nn(i.objective), status: i.status || 'planned',
      start_date: date(i.start_date), end_date: date(i.end_date), owner_id: nn(i.owner_id),
      launch_id: nn(i.launch_id), budget: num(i.budget), spent: num(i.spent), currency: nn(i.currency),
      target_leads: num(i.target_leads), leads: num(i.leads),
      target_reach: num(i.target_reach), reach: num(i.reach), notes: nn(i.notes),
    }),
  },
  social_launches: {
    table: 'social_launches',
    order: 'launch_date',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, name: r.name, kind: r.kind, catalog_id: r.catalog_id || null,
      launch_date: r.launch_date, status: r.status, owner_id: r.owner_id || null,
      audience: r.audience || '', positioning: r.positioning || '', pricing: r.pricing || '',
      checklist: jsonList(r.checklist), review: r.review || '',
      created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, name: String(i.name || '').trim() || 'Untitled launch',
      kind: i.kind === 'service' ? 'service' : 'product', catalog_id: nn(i.catalog_id),
      launch_date: date(i.launch_date), status: i.status || 'planning', owner_id: nn(i.owner_id),
      audience: nn(i.audience), positioning: nn(i.positioning), pricing: nn(i.pricing),
      checklist: jsonList(i.checklist), review: nn(i.review),
    }),
  },
  social_competitors: {
    table: 'social_competitors',
    order: 'name',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, name: r.name, website: r.website || '',
      handles: jsonObject(r.handles) || {}, strengths: r.strengths || '', weaknesses: r.weaknesses || '',
      notes: r.notes || '', snapshots: jsonList(r.snapshots),
      created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, name: String(i.name || '').trim() || 'Competitor',
      website: nn(String(i.website || '').trim()), handles: jsonObject(i.handles) || {},
      strengths: nn(i.strengths), weaknesses: nn(i.weaknesses), notes: nn(i.notes),
      snapshots: jsonList(i.snapshots),
    }),
  },
  // The project's own accounts (0125).
  social_accounts: {
    table: 'social_accounts',
    order: 'created_at',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, platform: r.platform, handle: r.handle || '', url: r.url || '',
      created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, platform: i.platform || 'other',
      handle: nn(String(i.handle || '').trim()), url: nn(String(i.url || '').trim()),
    }),
  },
  social_metrics: {
    table: 'social_metrics',
    order: 'period',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, platform: r.platform, period: date(r.period),
      followers: r.followers, reach: r.reach, impressions: r.impressions,
      engagements: r.engagements, posts: r.posts, clicks: r.clicks, notes: r.notes || '',
      created_at: r.created_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, platform: i.platform, period: date(i.period),
      followers: num(i.followers), reach: num(i.reach), impressions: num(i.impressions),
      engagements: num(i.engagements), posts: num(i.posts), clicks: num(i.clicks), notes: nn(i.notes),
    }),
  },

  project_documents: {
    table: 'project_documents',
    order: 'created_at',
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, record_id: r.record_id || null,
      financial_document_id: r.financial_document_id || null, created_at: r.created_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, record_id: nn(i.record_id),
      financial_document_id: nn(i.financial_document_id),
    }),
  },

  // The money links. Loaded only for a viewer holding project_financials.view
  // (see `requires`): for anyone else RLS would return nothing anyway, and not
  // asking is what keeps the section empty rather than "empty after a 200".
  // Written through projectService.allocate(), which saves a whole split in
  // one transaction; the generic add/update here is for single edits.
  project_allocations: {
    table: 'project_allocations',
    order: 'created_at',
    requires: ['project_financials', 'view'],
    fromRow: (r) => ({
      id: r.id, project_id: r.project_id, source_type: r.source_type, source_id: r.source_id,
      mode: r.mode, amount: r.amount == null ? null : Number(r.amount),
      note: r.note || '', created_by: r.created_by, created_at: r.created_at,
    }),
    toRow: (i) => ({
      project_id: i.project_id, source_type: i.source_type, source_id: i.source_id,
      mode: i.mode || 'full',
      amount: (i.mode || 'full') === 'full' ? null : num(i.amount),
      note: nn(i.note),
    }),
  },

  // Two sections, one table. `customers` is the billing view of a client and
  // `crm_leads` the pipeline view; since 0016 unified them they are the same row
  // seen through two adapters, which is the point of the merge.
  //
  // The `customers` section is deliberately UNFILTERED, and the Customers page
  // filters by status in the UI instead (entity-decision.md §5 row 3). The
  // distinction matters: customerService.upsert() dedupes an incoming client
  // against this cache by GSTIN, then email, then name, and a cache that held
  // only billable clients would never match a party still sitting in the
  // pipeline: so saving an invoice for them would create a second row for
  // someone the CRM already knows.
  customers: {
    table: 'clients',
    order: 'name',
    fromRow: (r) => ({
      // `extra` is spread FIRST, so a stray key inside it can never shadow a real
      // column. It used to be spread last, and CRM.jsx wrote `status` into extra
      // on every stage change, which then overwrote the real client_status here
      // with a CRM stage name like 'deal'.
      ...(r.extra || {}),
      id: r.id,
      clientName: r.name,
      name: r.name,
      person_name: r.person_name,
      clientEmail: r.email,
      email: r.email,
      contactPhone: r.phone,
      phone: r.phone,
      clientAddress: r.address,
      address: r.address,
      buyerGSTIN: r.gstin,
      gstin: r.gstin,
      buyerState: r.state,
      state: r.state,
      country_code: r.country_code || null,
      status: r.status,
      value: r.value,
      notes: r.notes,
      source: r.source,
      archived_at: r.archived_at,
      created_at: r.created_at,
      updated_at: r.updated_at,
      // 0074: the profile a project's Client Directory keeps. Present only
      // when the database has the columns. An update round-trips the cached
      // item, and these must not be sent to a database without them.
      ...('contacts' in r ? {
        industry: r.industry || '', website: r.website || '', logo_path: r.logo_path || null,
        contact_designation: r.contact_designation || '', alt_contact: r.alt_contact || '',
        client_since: r.client_since || null, contacts: Array.isArray(r.contacts) ? r.contacts : [],
      } : {}),
      // 0106: company details from Apollo, present only when the column is.
      ...('company_profile' in r ? { company_profile: r.company_profile || null } : {}),
    }),
    toRow: (i) => ({
      name: i.clientName || i.name || 'Unnamed',
      person_name: nn(i.person_name),
      email: nn(i.clientEmail || i.email),
      phone: nn(i.contactPhone || i.phone),
      address: nn(i.clientAddress || i.address),
      gstin: nn(i.buyerGSTIN || i.gstin),
      state: nn(i.buyerState || i.state),
      country_code: nn(i.country_code),
      status: i.status || 'active',
      value: num(i.value),
      notes: nn(i.notes),
      position: num(i.position, 0),
      source: i.source || 'manual',
      extra: i.extra || {},
      // 0074 columns go only when a caller sets them, so every older save path
      // (and a database without 0074) is untouched.
      ...optional(i, { industry: nn, website: nn, logo_path: nn, contact_designation: nn, alt_contact: nn, client_since: date, contacts: jsonList, company_profile: jsonObject }),
    }),
  },

  crm_leads: {
    table: 'clients',
    order: 'position',
    // The board shows the pipeline. A client who has been billed and is not in
    // any conversation is a customer, not a lead, and belongs on the other screen
    //: but 'active' stays here because that is what the "Deal" column is.
    filter: (q) => q.in('status', ['lead', 'contacted', 'active', 'lost']),
    fromRow: (r) => ({
      // extra first, for the same reason as the customers adapter above: a key
      // that leaked into the jsonb must not shadow a real column.
      ...(r.extra || {}),
      id: r.id,
      company_name: r.name,
      name: r.name,
      person_name: r.person_name,
      email: r.email,
      phone: r.phone,
      stage: r.status === 'active' ? 'deal' : r.status === 'lost' ? 'not_deal' : r.status,
      value: r.value,
      notes: r.notes,
      position: r.position,
      created_at: r.created_at,
    }),
    toRow: (i) => {
      // `status` is destructured out and thrown away deliberately. It is derived
      // from `stage` on the line below, and CRM.jsx sends both; without this it
      // fell into ...extra and was written into the clients.extra jsonb, where it
      // shadowed the real column on read.
      const { id: _id, company_name, name, person_name, email, phone, stage, value,
        notes, position, status: _st, created_at: _c, updated_at: _u, org_id: _o, ...extra } = i;
      return {
        name: nn(company_name || name || person_name) || 'Unnamed Lead',
        person_name: nn(person_name),
        email: nn(email),
        phone: nn(phone),
        status: stage === 'deal' ? 'active' : stage === 'not_deal' ? 'lost' : (stage || 'lead'),
        value: num(value),
        notes: nn(notes),
        position: num(position, 0),
        source: 'crm',
        extra,
      };
    },
  },

  // 0113: the CRM's deals and their timeline. A deal belongs to a client (the
  // organisation); a client can have many. Before 0113 the read fails and the
  // section is simply empty.
  crm_deals: {
    table: 'crm_deals',
    order: 'created_at',
    orderDesc: true,
    fromRow: (r) => ({
      id: r.id, name: r.name, client_id: r.client_id || null, project_id: r.project_id || null,
      owner_id: r.owner_id || null,
      value: r.value == null ? null : Number(r.value), currency: r.currency || null,
      probability: r.probability == null ? null : Number(r.probability),
      expected_close: r.expected_close || null,
      stage: r.stage || 'lead', stage_changed_at: r.stage_changed_at,
      state: r.state || 'open', state_changed_at: r.state_changed_at, closed_on: r.closed_on || null,
      lost_reason: r.lost_reason || '', source: r.source || '', description: r.description || '',
      contacts: Array.isArray(r.contacts) ? r.contacts : [],
      quote_ids: Array.isArray(r.quote_ids) ? r.quote_ids : [],
      starred_by: Array.isArray(r.starred_by) ? r.starred_by : [],
      position: r.position || 0,
      created_by: r.created_by || null, created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      name: String(i.name || '').trim() || 'Untitled deal',
      client_id: nn(i.client_id), project_id: nn(i.project_id), owner_id: nn(i.owner_id),
      value: i.value === '' || i.value == null ? null : num(i.value),
      currency: i.currency ? String(i.currency).toUpperCase() : null,
      probability: i.probability === '' || i.probability == null ? null : Math.max(0, Math.min(100, Math.round(Number(i.probability) || 0))),
      expected_close: date(i.expected_close),
      stage: i.stage || 'lead', state: i.state || 'open',
      lost_reason: nn(i.lost_reason), source: nn(i.source), description: nn(i.description),
      contacts: Array.isArray(i.contacts) ? i.contacts : [],
      quote_ids: Array.isArray(i.quote_ids) ? i.quote_ids : [],
      starred_by: Array.isArray(i.starred_by) ? i.starred_by : [],
      position: num(i.position, 0),
    }),
  },

  crm_deal_activities: {
    table: 'crm_deal_activities',
    order: 'created_at',
    orderDesc: true,
    fromRow: (r) => ({
      id: r.id, deal_id: r.deal_id, kind: r.kind, title: r.title || '', body: r.body || '',
      due_at: r.due_at || null, done: r.done === true, done_at: r.done_at || null,
      meta: r.meta || {}, created_by: r.created_by || null, created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      deal_id: i.deal_id, kind: i.kind || 'note', title: nn(i.title), body: nn(i.body),
      due_at: i.due_at || null, done: bool(i.done, false), meta: i.meta || {},
    }),
  },

  products: {
    table: 'products',
    order: 'created_at',
    fromRow: (r) => ({
      id: r.id, name: r.name, description: r.description, status: r.status,
      priority: r.priority, due_date: r.due_date, created_at: r.created_at,
    }),
    toRow: (i) => ({
      name: i.name || 'Untitled', description: nn(i.description),
      status: i.status || 'planned', priority: i.priority || 'medium',
      due_date: date(i.due_date),
    }),
  },

  // The sellable catalogue. NOT the same thing as `products` above, which is
  // the retired Product Planner's roadmap: see 0011_product_catalog.sql for
  // why the two are separate tables. The UI calls this one "Products Directory";
  // the planner's page is gone, its rows kept only for old expense links.
  //
  // units_sold / revenue / revenue_paid / invoice_count / last_sold_at are
  // trigger-owned and column-level revoked from `authenticated`, so toRow must
  // never emit them: sending one back would fail the UPDATE outright.
  catalog: {
    table: 'catalog_items',
    order: 'name',
    fromRow: (r) => ({
      id: r.id, name: r.name, sku: r.sku, description: r.description,
      category: r.category,
      unit_price: r.unit_price, unit: r.unit,
      hsn_sac: r.hsn_sac, tax_rate: r.tax_rate,
      track_inventory: r.track_inventory, stock_qty: r.stock_qty,
      low_stock_at: r.low_stock_at,
      archived_at: r.archived_at,
      units_sold: Number(r.units_sold) || 0,
      revenue: Number(r.revenue) || 0,
      revenue_paid: Number(r.revenue_paid) || 0,
      invoice_count: Number(r.invoice_count) || 0,
      last_sold_at: r.last_sold_at,
      // 0078, present only when the database has the columns.
      ...('belongs_to' in r ? { belongs_to: r.belongs_to || 'general', project_id: r.project_id || null } : {}),
      // 0083, present only when the database has the column: an update
      // round-trips the cached row, so a missing column must stay missing.
      ...('item_kind' in r ? { item_kind: r.item_kind === 'service' ? 'service' : 'product' } : {}),
      created_at: r.created_at, updated_at: r.updated_at,
    }),
    toRow: (i) => ({
      name: i.name || 'Untitled',
      // Blank is not a SKU. nn() turns '' into null, which is what the partial
      // unique index wants: otherwise every product without a code would
      // collide with every other one on the empty string.
      sku: nn(i.sku ? String(i.sku).trim() : null),
      description: nn(i.description),
      category: nn(i.category),
      unit_price: num(i.unit_price, 0),
      unit: i.unit || 'Nos',
      hsn_sac: nn(i.hsn_sac),
      tax_rate: num(i.tax_rate, 18),
      track_inventory: bool(i.track_inventory, false),
      stock_qty: num(i.stock_qty, 0),
      low_stock_at: num(i.low_stock_at),
      archived_at: nn(i.archived_at),
      ...optional(i, { belongs_to: belongsTo, project_id: nn }),
      ...optional(i, { item_kind: (v) => (v === 'service' ? 'service' : 'product') }),
    }),
  },

  // Money out. `treatment` and `paid_on` are stamped by app.expense_guard()
  // (0038); whatever is sent for them is ignored, so toRow does not send them.
  expenses: {
    table: 'expenses',
    order: 'incurred_on',
    fromRow: (r) => ({
      id: r.id, description: r.description, amount: r.amount,
      category: r.category, date: r.incurred_on, incurred_on: r.incurred_on,
      tax_amount: Number(r.tax_amount) || 0, receipt_path: r.receipt_path || null,
      vendor_id: r.vendor_id || null,
      treatment: r.treatment || 'operating',
      payment_method: r.payment_method || 'bank_transfer',
      reference: r.reference || null,
      employee_id: r.employee_id || null, product_id: r.product_id || null,
      status: r.status || 'paid', paid_on: r.paid_on || null,
      notes: r.notes || null,
      // 0041 dimensions. `amount` above is the base-currency figure every total
      // sums; original_amount is what was actually paid, in `currency`.
      country_code: r.country_code || null, place_of_supply: r.place_of_supply || null,
      is_inter_state: r.is_inter_state === true,
      tax_rate: Number(r.tax_rate) || 0,
      currency: r.currency || 'INR', fx_rate: Number(r.fx_rate) || 1,
      original_amount: r.original_amount == null ? Number(r.amount) || 0 : Number(r.original_amount),
      department_id: r.department_id || null, client_id: r.client_id || null,
      billable: r.billable === true,
      quantity: r.quantity == null ? null : Number(r.quantity), unit: r.unit || null,
      // 0080: the purchase bill this entry pays, if any.
      purchase_invoice_id: r.purchase_invoice_id || null,
      // 0094: the entries one payment was saved as share this.
      payment_group_id: r.payment_group_id || null,
      // 0095, present only when the database has the column.
      ...('receipt_number' in r ? { receipt_number: r.receipt_number || '' } : {}),
      // 0103, present only when the database has the column.
      ...('tds_amount' in r ? { tds_amount: Number(r.tds_amount) || 0 } : {}),
      // 0109: the month a salary pays for, present only when the database has the column.
      ...('pay_period' in r ? { pay_period: r.pay_period || null } : {}),
      // 0117: Miscellaneous or Internal Purpose, present only when the database has the column.
      ...('paid_to' in r ? { paid_to: r.paid_to || null } : {}),
      created_at: r.created_at, updated_at: r.updated_at,
    }),
    // `amount` is deliberately NOT sent: app.expense_guard() derives it from
    // original_amount × fx_rate (0041). Sending both would have the guard
    // recompute it from the old original on every edit and silently discard the
    // change.
    toRow: (i) => ({
      description: i.description || '',
      original_amount: num(i.original_amount ?? i.amount, 0),
      currency: (i.currency || baseCurrency()).toUpperCase(),
      fx_rate: num(i.fx_rate, 1) || 1,
      category: i.category || 'other_expense',
      incurred_on: date(i.date || i.incurred_on) || date(nowIso()),
      tax_amount: num(i.tax_amount, 0), tax_rate: num(i.tax_rate, 0),
      receipt_path: nn(i.receipt_path),
      vendor_id: nn(i.vendor_id),
      payment_method: i.payment_method || 'bank_transfer',
      reference: nn(i.reference),
      employee_id: nn(i.employee_id), product_id: nn(i.product_id),
      department_id: nn(i.department_id), client_id: nn(i.client_id),
      billable: bool(i.billable, false),
      country_code: nn(i.country_code), place_of_supply: nn(i.place_of_supply),
      is_inter_state: bool(i.is_inter_state, false),
      quantity: i.quantity === '' || i.quantity == null ? null : num(i.quantity, 0),
      unit: nn(i.unit),
      status: i.status === 'pending' ? 'pending' : 'paid',
      notes: nn(i.notes),
      // 0080. Sent only when the entry pays a bill, so an ordinary entry still
      // saves on a database without the column. Category, vendor and GST of a
      // bill payment are stamped from the bill by app.expense_bill_link().
      // `unlink_bill` takes an adjusted advance back off its bill (0093).
      ...(i.purchase_invoice_id ? { purchase_invoice_id: i.purchase_invoice_id }
        : i.unlink_bill ? { purchase_invoice_id: null } : {}),
      // 0094. Sent only when set, so a payment that is one entry still saves
      // on a database without the column.
      ...(i.payment_group_id ? { payment_group_id: i.payment_group_id } : {}),
      // 0095. Sent only once the entry has one (typed, or read from a database
      // with the column), so an entry without it still saves before 0095.
      ...optional(i, { receipt_number: nn }),
      // 0103. Same rule: only an entry that has TDS (or read it back) sends it.
      ...optional(i, { tds_amount: (v) => num(v, 0) }),
      // 0109. Sent only by the Pay button (or an entry read back with one).
      ...(i.pay_period ? { pay_period: date(i.pay_period) } : {}),
      // 0117. Sent only once the entry has one (picked, or read back from a
      // database with the column), so an entry without it still saves before 0117.
      ...optional(i, { paid_to: (v) => (v === 'misc' || v === 'internal' ? v : null) }),
    }),
  },

  // Money in that no invoice represents (0038). `treatment`, `net_amount` and
  // `country_code` are derived by app.income_entry_guard(), so they are read
  // back but never sent.
  income_entries: {
    table: 'income_entries',
    order: 'received_on',
    orderDesc: true,
    fromRow: (r) => ({
      id: r.id, description: r.description, category: r.category,
      treatment: r.treatment,
      amount: Number(r.amount) || 0,
      tax_amount: Number(r.tax_amount) || 0,
      net_amount: Number(r.net_amount) || 0,
      // `date` alongside received_on for the same reason expenses carries both:
      // the shared period filters read `date` on every kind of entry.
      date: r.received_on, received_on: r.received_on,
      client_id: r.client_id || null, document_id: r.document_id || null,
      payment_method: r.payment_method || 'bank_transfer',
      reference: r.reference || null, country_code: r.country_code || null,
      receipt_path: r.receipt_path || null, notes: r.notes || null,
      place_of_supply: r.place_of_supply || null,
      is_inter_state: r.is_inter_state === true,
      tax_rate: Number(r.tax_rate) || 0,
      currency: r.currency || 'INR', fx_rate: Number(r.fx_rate) || 1,
      original_amount: r.original_amount == null ? Number(r.amount) || 0 : Number(r.original_amount),
      catalog_item_id: r.catalog_item_id || null,
      quantity: r.quantity == null ? null : Number(r.quantity), unit: r.unit || null,
      // 0095, present only when the database has the column.
      ...('receipt_number' in r ? { receipt_number: r.receipt_number || '' } : {}),
      // 0098, money back from a vendor.
      ...('vendor_id' in r ? { vendor_id: r.vendor_id || null } : {}),
      // 0124: TDS the client withheld, and the rate it was worked out at.
      ...('tds_amount' in r ? { tds_amount: Number(r.tds_amount) || 0, tds_rate: r.tds_rate == null ? null : Number(r.tds_rate) } : {}),
      // 0118: Miscellaneous or Internal Purpose, present only when the database has the column.
      ...('paid_to' in r ? { paid_to: r.paid_to || null } : {}),
      created_at: r.created_at, updated_at: r.updated_at,
    }),
    // As with expenses: `amount` is derived by the guard from original_amount ×
    // fx_rate and must not be sent.
    toRow: (i) => ({
      description: i.description || '',
      category: i.category || 'other_income',
      original_amount: num(i.original_amount ?? i.amount, 0),
      currency: (i.currency || baseCurrency()).toUpperCase(),
      fx_rate: num(i.fx_rate, 1) || 1,
      tax_amount: num(i.tax_amount, 0), tax_rate: num(i.tax_rate, 0),
      received_on: date(i.date || i.received_on) || date(nowIso()),
      client_id: nn(i.client_id), document_id: nn(i.document_id),
      catalog_item_id: nn(i.catalog_item_id),
      payment_method: i.payment_method || 'bank_transfer',
      reference: nn(i.reference),
      country_code: nn(i.country_code), place_of_supply: nn(i.place_of_supply),
      is_inter_state: bool(i.is_inter_state, false),
      quantity: i.quantity === '' || i.quantity == null ? null : num(i.quantity, 0),
      unit: nn(i.unit),
      receipt_path: nn(i.receipt_path), notes: nn(i.notes),
      // 0095, as on expenses.
      ...optional(i, { receipt_number: nn }),
      // 0124. Sent only once the form has touched TDS, so a credit still saves before 0124.
      ...optional(i, { tds_amount: (v) => num(v, 0), tds_rate: (v) => (v === '' || v == null ? null : num(v)) }),
      // 0098. Sent only once the entry has one (picked on the form, or read
      // from a database with the column), so a credit still saves before 0098.
      ...optional(i, { vendor_id: nn }),
      // 0118. Same rule, so a credit without one still saves before 0118.
      ...optional(i, { paid_to: (v) => (v === 'misc' || v === 'internal' ? v : null) }),
    }),
  },

  // Supplier directory (0028). Archived rather than deleted once billed.
  vendors: {
    table: 'vendors',
    order: 'company_name',
    fromRow: (r) => ({
      id: r.id, company_name: r.company_name, contact_name: r.contact_name,
      email: r.email, phone: r.phone, address: r.address, state: r.state,
      gstin: r.gstin, payment_terms_days: r.payment_terms_days,
      category: r.category, notes: r.notes, archived_at: r.archived_at,
      // 0074, present only when the database has the columns (see customers).
      ...('contacts' in r ? {
        logo_path: r.logo_path || null, website: r.website || '', contacts: Array.isArray(r.contacts) ? r.contacts : [],
        contract_start: r.contract_start || null, contract_end: r.contract_end || null,
        contract_value: r.contract_value == null ? null : Number(r.contract_value), status: r.status || 'active',
      } : {}),
      // 0078: general or internal when on no project (projects via project_vendors).
      ...('belongs_to' in r ? { belongs_to: r.belongs_to || 'general' } : {}),
      // 0106: company details from Apollo.
      ...('company_profile' in r ? { company_profile: r.company_profile || null } : {}),
      created_at: r.created_at,
    }),
    toRow: (i) => ({
      company_name: (i.company_name || '').trim(),
      contact_name: nn(i.contact_name), email: nn(i.email), phone: nn(i.phone),
      address: nn(i.address), state: nn(i.state),
      gstin: nn((i.gstin || '').trim().toUpperCase()),
      payment_terms_days: num(i.payment_terms_days, 30),
      category: nn(i.category), notes: nn(i.notes),
      archived_at: nn(i.archived_at),
      ...optional(i, {
        logo_path: nn, website: nn, contacts: jsonList, contract_start: date, contract_end: date,
        contract_value: (v) => (v === '' || v == null ? null : num(v)), status: (v) => (v === 'inactive' ? 'inactive' : 'active'),
        belongs_to: belongsTo, company_profile: jsonObject,
      }),
    }),
  },

  // Bills received from vendors (0028). tax_amount, total (+ round_off, 0079)
  // and status are recomputed by app.purchase_invoice_guard(); what is sent for them is ignored.
  purchase_invoices: {
    table: 'purchase_invoices',
    order: 'bill_date',
    fromRow: (r) => ({
      id: r.id, vendor_id: r.vendor_id, bill_number: r.bill_number,
      bill_date: r.bill_date, due_date: r.due_date, category: r.category,
      description: r.description,
      subtotal: Number(r.subtotal) || 0, tax_rate: Number(r.tax_rate) || 0,
      tax_amount: Number(r.tax_amount) || 0, total: Number(r.total) || 0,
      round_off: Number(r.round_off) || 0,
      other_amount: Number(r.other_amount) || 0, other_label: r.other_label || '', other_tax_rate: Number(r.other_tax_rate) || 0,
      items: Array.isArray(r.items) ? r.items : [],
      discount_type: r.discount_type || '', discount_value: Number(r.discount_value) || 0, discount_amount: Number(r.discount_amount) || 0,
      amount_paid: Number(r.amount_paid) || 0, status: r.status,
      paid_on: r.paid_on, receipt_path: r.receipt_path, notes: r.notes,
      created_at: r.created_at,
    }),
    toRow: (i) => ({
      vendor_id: i.vendor_id, bill_number: (i.bill_number || '').trim(),
      bill_date: date(i.bill_date) || date(nowIso()),
      due_date: date(i.due_date), category: i.category || 'Operations',
      description: nn(i.description),
      subtotal: num(i.subtotal, 0), tax_rate: num(i.tax_rate, 18),
      amount_paid: num(i.amount_paid, 0),
      status: i.status === 'void' ? 'void' : 'unpaid',
      receipt_path: nn(i.receipt_path), notes: nn(i.notes),
      // 0079. Sent only when the form set it, so a bill still saves on a
      // database without the column.
      // 0086. The same, for the other amount and its GST rate.
      ...optional(i, {
        round_off: (v) => num(v, 0),
        other_amount: (v) => num(v, 0), other_tax_rate: (v) => num(v, 0),
        other_label: (v) => nn(v),
        // 0099. Items bought and the discount on them; subtotal is already net of it.
        items: (v) => (Array.isArray(v) ? v : []).map((x) => ({
          name: String(x.name || '').trim(), price: num(x.price, 0), quantity: num(x.quantity, 0), amount: num(x.amount, 0),
        })),
        discount_type: (v) => (v === 'percent' || v === 'amount' ? v : null),
        discount_value: (v) => num(v, 0), discount_amount: (v) => num(v, 0),
      }),
    }),
  },

  // HR documents. doc_number is NOT NULL with unique(org_id, doc_number), and
  // HR records never had a number under Firebase. So one is allocated by the
  // next_document_number() RPC before insert.
  records: {
    table: 'records',
    order: 'created_at',
    needsDocNumber: true,
    // The form snapshot is spread first so the promoted columns win: they are
    // the authoritative copy, and it is where status changes land. The
    // recipient falls back into the snapshot because documents saved from the
    // form pages keep the candidate under data.studentName and left
    // recipient_name null.
    fromRow: (r) => {
      const d = r.data || {};
      return {
        ...d,
        data: d,
        id: r.id, doc_number: r.doc_number, type: r.type, status: r.status,
        title: r.title,
        employee_id: r.employee_id ?? d.employee_id ?? null,
        issued_to: r.recipient_name || d.studentName || d.recipientName || d.name || '',
        recipient_email: r.recipient_email || d.email || '',
        issue_date: r.issue_date, created_at: r.created_at,
        company_profile: r.company_snapshot,
      };
    },
    toRow: (i) => {
      const { id: _id, doc_number: _dn, type, status, title, employee_id, issued_to,
        recipient_email, issue_date, created_at: _c, updated_at: _u, org_id: _o,
        company_profile, data, ...rest } = i;
      // Two shapes reach this table: the document forms save the whole form
      // under `data` (studentName/email), while OfferTracker and the notices
      // pass the promoted fields at the top level. Look in both, or the portal
      // gets a document addressed to nobody.
      const d = data || {};
      const docType = normalizeDocType(type);
      const recipientName = nn(issued_to || rest.recipientName || rest.studentName
        || d.studentName || d.recipientName || d.name);
      return {
        type: docType, status: status || 'draft',
        // `title` is what the recipient portal and the records list call the
        // document, and it is NOT NULL. OfferTracker and the notices don't send
        // one, so name it after the type and the person it is addressed to.
        title: title || [RECORD_TITLES[docType] || 'Document', recipientName]
          .filter(Boolean).join(' · '),
        employee_id: nn(employee_id ?? d.employee_id),
        recipient_name: recipientName,
        recipient_email: nn(recipient_email || rest.email || d.email),
        issue_date: date(issue_date) || date(nowIso()),
        // The forms reach this table two ways. documentStore.save() passes the
        // profile at the top level, but storageService.save() nests the whole
        // form under `data` · so a document saved from the HR pages left
        // company_snapshot as {} while its branding sat one level down. Look in
        // both, or the snapshot column is empty for exactly the documents that
        // outlive a rebrand.
        company_snapshot: scrubSnapshot(company_profile || d.company_profile),
        data: { ...d, ...rest },
      };
    },
  },

  fin_notifs: {
    table: 'notifications',
    order: 'created_at',
    orderDesc: true,
    fromRow: (r) => ({
      id: r.id, type: r.type, title: r.title, message: r.message,
      record_id: r.record_id, financial_doc_id: r.financial_doc_id,
      project_id: r.project_id || null,
      document_id: r.financial_doc_id || r.record_id,
      created_at: r.created_at,
      // Read state is per-user now (notification_reads), merged in on load.
      read: r._read === true,
    }),
    toRow: (i) => ({
      type: i.type || 'info', title: i.title || '', message: nn(i.message),
      record_id: nn(i.record_id), financial_doc_id: nn(i.financial_doc_id),
    }),
  },

  fin_recurring: {
    table: 'recurring_invoices',
    order: 'created_at',
    // The recurring form and list (RecurringInvoiceForm.jsx) speak camelCase.
    // Both directions translate: the form's names win, since an edited row
    // still carries the stale columns. So a saved template keeps its client, dates,
    // cycle and totals: before this only the name, items and project survived
    // the round trip, and the list showed '-' for every client. A paused or
    // cancelled template is stored as active = false and reads back as paused.
    fromRow: (r) => ({
      ...r, id: r.id,
      clientName: r.bill_to_name, clientCompany: r.bill_to_company || '', clientEmail: r.bill_to_email || '',
      clientAddress: r.bill_to_address || '', clientGstin: r.bill_to_gstin || '',
      invoicePrefix: r.invoice_prefix, startDate: r.start_date, endDate: r.end_date || '',
      noEndDate: r.no_end_date, nextInvoiceDate: r.next_invoice_date, dueOffsetDays: r.due_offset_days,
      totalCycles: r.total_cycles, autoAction: r.auto_action === 'send' ? 'sent' : r.auto_action,
      frequency: r.frequency === 'half_yearly' ? 'half-yearly' : r.frequency, gstRate: Number(r.gst_rate),
      subtotal: Number(r.subtotal), gst: Number(r.gst_amount), grandTotal: Number(r.grand_total),
      notes: r.notes || '', status: r.active ? 'active' : 'paused',
    }),
    toRow: (i) => ({
      customer_id: nn(i.customer_id),
      bill_to_name: i.clientName || i.bill_to_name || 'Unnamed',
      bill_to_company: nn(i.clientCompany ?? i.bill_to_company), bill_to_email: nn(i.clientEmail ?? i.bill_to_email),
      bill_to_address: nn(i.clientAddress ?? i.bill_to_address), bill_to_gstin: nn(i.clientGstin ?? i.bill_to_gstin),
      invoice_prefix: i.invoicePrefix || i.invoice_prefix || 'INV',
      frequency: String(i.frequency || 'monthly').replace('-', '_'),
      start_date: date(i.startDate ?? i.start_date) || date(nowIso()),
      end_date: date(i.endDate ?? i.end_date), no_end_date: bool(i.noEndDate ?? i.no_end_date, true),
      next_invoice_date: date(i.nextInvoiceDate ?? i.next_invoice_date),
      due_offset_days: num(i.dueOffsetDays ?? i.due_offset_days, 15),
      total_cycles: num(i.totalCycles ?? i.total_cycles), cycles_completed: num(i.cycles_completed, 0),
      auto_action: (i.autoAction || i.auto_action) === 'sent' ? 'send' : (i.autoAction || i.auto_action || 'draft'),
      gst_rate: num(i.gstRate ?? i.gst_rate, 18), subtotal: num(i.subtotal, 0),
      gst_amount: num(i.gst ?? i.gst_amount, 0), grand_total: num(i.grandTotal ?? i.grand_total, 0),
      items: Array.isArray(i.items) ? i.items : [],
      notes: nn(i.notes), active: i.status ? i.status === 'active' : bool(i.active, true),
      // 0054: the template's project; every invoice generated from it is
      // allocated to that project by the database.
      project_id: nn(i.project_id),
    }),
  },
};

function employeeFromRow(r) {
  const comp = r.employee_compensation?.[0] || r.employee_compensation || null;
  return {
    id: r.id,
    studentName: r.full_name, name: r.full_name, full_name: r.full_name,
    email: r.email, phone: r.phone, address: r.address, studentAddress: r.address,
    location: r.location, // 0076
    employee_code: r.employee_code || '', // 0082: assigned by the database
    role: r.role,
    department: deptNameById(r.department_id), department_id: r.department_id,
    offerType: r.employment_type,
    is_owner: r.is_owner,
    supervisorName: r.supervisor_name, reports_to: r.reports_to,
    responsibilities: r.responsibilities,
    startDate: r.start_date, endDate: r.end_date,
    acceptanceDeadline: r.acceptance_deadline,
    exited_at: r.exited_at, exit_reason: r.exit_reason,
    // ExEmployees.jsx renders `terminated_at || termination_date` and
    // Employees.jsx filters on `termination_date`. Neither was ever a column
    // and neither was ever written, so the archive showed a blank date on every
    // row. `exited_at` is the real value; expose it under the names the UI
    // already asks for rather than renaming the columns underneath it.
    terminated_at: r.exited_at, termination_date: r.exited_at,
    status: r.exited_at ? 'terminated' : 'active',
    created_at: r.created_at,
    // 0029. `user_id` is the login attached to this record; `access_revoked_at`
    // is stamped by app.revoke_employee_access() when the exit deletes their
    // membership, which is what ExEmployees.jsx shows as proof access is gone.
    photo_path: r.photo_path,
    // 0032: personal details the employee keeps current from their portal.
    date_of_birth: r.date_of_birth, bio: r.bio,
    emergency_contact_name: r.emergency_contact_name,
    emergency_contact_phone: r.emergency_contact_phone,
    user_id: r.user_id,
    access_revoked_at: r.access_revoked_at,
    // employee_compensation is admin-only under RLS. A non-admin simply gets
    // no row back: not an error. So these stay undefined rather than throwing.
    ...(comp ? {
      stipend: comp.amount, salary: comp.amount, currency: comp.currency,
      isPaid: comp.is_paid, paymentFrequency: comp.payment_frequency,
    } : {}),
  };
}

function employeeToRow(i) {
  return {
    full_name: String(i.studentName ?? i.name ?? i.full_name ?? '').trim() || 'Unnamed',
    email: nn(i.email), phone: nn(i.phone),
    address: nn(i.studentAddress ?? i.address),
    // 0076. Sent only once the form has a value for it: a database without
    // the column would otherwise reject every employee save.
    ...(i.location !== undefined ? { location: nn(String(i.location ?? '').trim()) } : {}),
    // 0082. Only when one was typed (a bulk import's own); the database numbers the rest.
    ...(i.employee_code && String(i.employee_code).trim() ? { employee_code: String(i.employee_code).trim() } : {}),
    role: nn(i.role),
    department_id: i.department_id ?? deptIdByName(i.department),
    employment_type: EMPLOYMENT_TYPES.includes(i.offerType) ? i.offerType : 'fulltime',
    supervisor_name: nn(i.supervisorName),
    reports_to: nn(i.reports_to),
    responsibilities: nn(i.responsibilities),
    is_owner: bool(i.is_owner),
    start_date: date(i.startDate), end_date: date(i.endDate),
    acceptance_deadline: date(i.acceptanceDeadline),
    // `user_id` is deliberately absent: linking a login is meService's job, not
    // a field an employee form can overwrite by round-tripping a stale object.
    photo_path: nn(i.photo_path),
  };
}

// The app and admin panel disagree on the offer key ('offer' vs 'offer_letter');
// the enum uses 'offer'.
const RECORD_TITLES = {
  offer: 'Offer Letter', certificate: 'Certificate', nda: 'NDA', mou: 'MoU', agreement: 'Agreement',
  role_change: 'Role Change Notice', termination: 'Termination Notice',
};

function normalizeDocType(type) {
  return type === 'offer_letter' ? 'offer' : type;
}

// Documents embed a snapshot of the company profile. Under Firebase that
// snapshot carried the Gmail app password into every record. Strip anything
// secret before it lands in company_snapshot.
//
// Banking is on this list as well as the credentials, and it has to be: _profile
// is org columns PLUS org_banking (see loadProfile below), and company_snapshot
// is handed to recipients. api/portal.js deliberately skips the org_banking
// lookup for records: an offer letter has no business carrying account numbers
// to a candidate: but it merges the snapshot underneath the live profile, so
// anything left in here reaches the recipient anyway and defeats that check.
// 0001_init.sql:380 states the same contract for the ETL ("strips
// gmail_app_password / bank_* / gstin"); this is the app honouring it.
//
// Nothing renders banking from the snapshot: the invoice forms copy the live
// values into the document's own payload (`docData.bank`, `docData.upi_id`) and
// the portal falls back to the live org_banking read, which only financial
// documents get.
// Secrets never enter a stored snapshot; see scrubSnapshot in src/shared/finDocs.js.
const scrubSnapshot = (profile) => scrubShared(profile, _cache._profile?.signature_path);

// Sections that are a single jsonb blob rather than a table of rows.
const SINGLETONS = {
  hierarchy: {
    table: 'org_settings',
    column: 'hierarchy',
    empty: () => ({ nodes: {}, edges: {} }),
  },
};

// ─── Profile ──────────────────────────────────────────────────────────────────
//
// Firebase kept all 42 profile fields in one document. The schema splits them by
// sensitivity, and RLS enforces the split:
//   organizations: readable by any member
//   org_banking: owner/admin only
//   org_secrets: NO client policy: write-only from the browser, never read
//   subscriptions: select only; plan can no longer be self-granted

const BANKING_FIELDS = ['gstin', 'cin', 'upi_id', 'bank_name',
  'bank_account_number', 'bank_ifsc', 'bank_account_type'];
const SECRET_FIELDS = ['gmail_user', 'gmail_app_password', 'emailjs_service_id',
  'emailjs_template_id', 'emailjs_public_key'];
const ORG_FIELDS = ['company_name', 'company_tagline', 'company_email',
  'company_phone', 'company_website', 'company_address', 'company_description',
  'owner_full_name', 'owner_role', 'document_designation', 'industry', 'country',
  'state', 'currency', 'city', 'company_size', 'primary_contact_name', 'use_cases', 'account_usage',
  'referral_source', 'include_logo', 'logo_path', 'signature_path', 'stamp_path',
  'stamp_type', 'stamp_city'];

// The app says logo_url/signature_url/stamp_url; the schema stores Storage
// object paths in logo_path/signature_path/stamp_path.
const URL_TO_PATH = { logo_url: 'logo_path', signature_url: 'signature_path', stamp_url: 'stamp_path' };
const PATH_TO_URL = { logo_path: 'logo_url', signature_path: 'signature_url', stamp_path: 'stamp_url' };
// Which bucket each image lives in, for turning a stored path into a URL.
const PATH_BUCKET = {
  logo_path: IMAGE_KINDS.logo.bucket,
  stamp_path: IMAGE_KINDS.stamp.bucket,
  signature_path: IMAGE_KINDS.signature.bucket,
};

function splitProfileUpdates(updates) {
  const org = {}, banking = {}, secrets = {};
  for (const [rawKey, value] of Object.entries(updates || {})) {
    // An explicit *_path (set by the upload flow) wins over the display-only
    // *_url alongside it, which holds a signed or CDN URL that must never be
    // written back to the column.
    if (URL_TO_PATH[rawKey] && updates[URL_TO_PATH[rawKey]] !== undefined) continue;
    const key = URL_TO_PATH[rawKey] || rawKey;
    // A blank banking field means "not set". org_banking's gstin and bank_ifsc
    // checks accept NULL but reject '', and the profile form always posts every
    // field, so an org with no IFSC could not save anything, email settings
    // included: until the blank became a NULL.
    if (BANKING_FIELDS.includes(key)) {
      banking[key] = typeof value === 'string' && value.trim() === '' ? null : value;
    }
    else if (SECRET_FIELDS.includes(key)) {
      // An empty secret means "the form could not show me what is stored", not
      // "delete what is stored". org_secrets is write-only. The profile form
      // reloads with a blank App Password every time because there is no way to
      // read one back: so passing the blank through would make every unrelated
      // profile edit (a new address, a new logo) silently wipe the org's Gmail
      // credentials and break all outbound email. Clearing is a deliberate act
      // and has to send an explicit null.
      if (value === '' || value === undefined) continue;
      secrets[key] = value;
    }
    else if (ORG_FIELDS.includes(key)) org[key] = value;
    // Anything else (id, plan, is_premium, ai_message_count, created_at) is
    // derived or server-owned and is silently dropped rather than rejected.
  }
  return { org, banking, secrets };
}

function createEmptyCache(profile = {}) {
  const cache = { _profile: profile || {}, _usage: {}, _role: null, _perms: {} };
  Object.keys(SECTIONS).forEach((s) => { cache[s] = {}; });
  Object.entries(SINGLETONS).forEach(([s, def]) => { cache[s] = def.empty(); });
  return cache;
}

// ─── Local change notification ────────────────────────────────────────────────
//
// Realtime is the cross-client channel, but it round-trips through the server
// and is not guaranteed to be enabled for every table. Every local mutation
// already writes the in-memory cache, so listeners are told about it directly:
// the tab that made the change repaints on the spot instead of waiting for a
// realtime echo (or a manual refresh when there is none).
const _subs = new Map();

function subscribeSection(section, emit) {
  let set = _subs.get(section);
  if (!set) { set = new Set(); _subs.set(section, set); }
  set.add(emit);
  return () => {
    const s = _subs.get(section);
    if (!s) return;
    s.delete(emit);
    if (s.size === 0) _subs.delete(section);
  };
}

/** Push the current cache value for `section` to every live listener. */
function notifySection(section) {
  const set = _subs.get(section);
  if (!set || set.size === 0) return;
  const singleton = SINGLETONS[section];
  const value = _cache[section] ?? (singleton ? singleton.empty() : {});
  set.forEach((emit) => {
    try { emit(value); } catch (e) { console.warn(`[orgStore] listener for '${section}' threw:`, e.message); }
  });
}

// Every local write to a section bumps its counter. A section read that was
// sent before a write and answers after it carries the database as it was
// before the write; listenSection checks the counter and reads again rather
// than putting that older picture over the newer cache (a task just added
// vanishing from the screen until the next reload).
const _writeSeq = {};
function bumpWrite(section) { _writeSeq[section] = (_writeSeq[section] || 0) + 1; }

function persistToLS() {
  if (!_orgId) return;
  try {
    localStorage.setItem(LS_KEY(_orgId), JSON.stringify(_cache));
  } catch (e) {
    console.warn('[orgStore] localStorage write failed:', e.message);
  }
}

/** Erase every company's cached copy from this browser. The cache holds
    employees with pay, bank details, clients and invoices in plain text, so it
    must not outlive the session that wrote it. */
export function forgetLocalOrgData() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith('edgeos_org_')) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch { /* storage unavailable: nothing was written either */ }
}

function readFromLS(orgId) {
  try {
    const raw = localStorage.getItem(LS_KEY(orgId));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

// ─── The caller's own permissions ─────────────────────────────────────────────
//
// A snapshot of the caller's permissions: their role's, with their own
// exceptions (0062) applied: so screens can decide what to SHOW. It decides
// nothing else: RLS reads the same rows on every request, and a stale snapshot
// can only ever hide a control that would have worked or show one the
// database then refuses.
async function loadMyPermissions(orgId) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { role: null, perms: {} };
  const { data: m } = await supabase.from('memberships')
    .select('role').eq('org_id', orgId).eq('user_id', user.id).maybeSingle();
  if (!m?.role) return { role: null, perms: {} };
  return { role: m.role, perms: await loadEffectivePermissions(orgId, m.role) };
}

const canDo = (resource, action) => _cache._perms?.[resource]?.[action] === true;

/** A section with `requires: [resource, action]` is not requested at all
    unless the caller holds that permission. */
const sectionAllowed = (def) => !def?.requires || canDo(def.requires[0], def.requires[1]);

function keyById(rows, fromRow) {
  const out = {};
  for (const row of rows || []) {
    const item = fromRow(row);
    out[item.id] = item;
  }
  return out;
}

// ─── Public API ───────────────────────────────────────────────────────────────

export const orgStore = {
  async load(orgId) {
    if (!orgId) return null;
    _orgId = orgId;

    // Paint from the last known state immediately; the network fill replaces it.
    const cached = readFromLS(orgId);
    if (cached && Object.keys(cached).length > 0) {
      _cache = cached;
      _loaded = true;
    } else {
      _cache = createEmptyCache();
    }

    const [orgRes, bankingRes, subRes, settingsRes, usageRes, mine, deptRes] = await Promise.all([
      supabase.from('organizations').select('*').eq('id', orgId).maybeSingle(),
      // Admin-only: a plain member gets null here, not an error.
      supabase.from('org_banking').select('*').eq('org_id', orgId).maybeSingle(),
      supabase.from('subscriptions').select('plan, status, current_period_end').eq('org_id', orgId).maybeSingle(),
      supabase.from('org_settings').select('*').eq('org_id', orgId).maybeSingle(),
      // Read-only for every client role; the server and the triggers write it.
      supabase.from('usage_counters').select('*').eq('org_id', orgId).maybeSingle(),
      loadMyPermissions(orgId).catch(() => ({ role: null, perms: {} })),
      // Departments in the first round, not a round of their own: employee rows
      // map department_id -> name against them, and they are mapped below,
      // before the other sections.
      supabase.from('departments').select('*').eq('org_id', orgId).order('name'),
    ]);

    if (orgRes.error) throw orgRes.error;
    if (!orgRes.data) {
      // Not a member, or soft-deleted: both are invisible under RLS.
      _cache = createEmptyCache();
      _loaded = false;
      return null;
    }

    const org = orgRes.data;
    const profile = { ...org };
    // The columns hold Storage object paths. Resolve them to something an
    // <img> can render: a CDN URL for the public branding bucket, a signed URL
    // for the private signatures bucket. Values that are already a data: or
    // http: URL pass straight through, so hand-entered logo links and any
    // leftover base64 keep working.
    await Promise.all(Object.entries(PATH_TO_URL).map(async ([pathKey, urlKey]) => {
      profile[urlKey] = await resolveImageUrl(org[pathKey], PATH_BUCKET[pathKey]);
    }));
    Object.assign(profile, bankingRes.data || {});
    profile.plan = subRes.data?.plan || 'free';
    profile.is_premium = profile.plan !== 'free';
    // A database without 0091 has no state/currency columns; keep what this
    // browser last saved for the org rather than reverting to INR.
    const prev = _cache?._profile?.id === orgId ? _cache._profile : {};
    for (const k of ['state', 'currency']) if (!(k in org) && prev[k]) profile[k] = prev[k];
    _cache._profile = profile;
    _cache._usage = usageRes.data || {};
    _cache._role = mine.role;
    _cache._perms = mine.perms;

    _cache.hierarchy = settingsRes.data?.hierarchy || SINGLETONS.hierarchy.empty();

    // Departments first: employee rows map department_id -> name against them.
    if (deptRes.error) throw deptRes.error;
    _cache.departments = keyById(deptRes.data, SECTIONS.departments.fromRow);

    const names = Object.keys(SECTIONS).filter((s) => s !== 'departments');
    // Invoices, quotations and proformas load alongside the sections rather
    // than after them; only the notification reads need the sections first.
    const finDocsLoaded = hydrateFinancialDocuments(orgId);
    const results = await Promise.all(names.map(async (name) => {
      const def = SECTIONS[name];
      if (!sectionAllowed(def)) return [name, {}];
      const select = def.table === 'employees' ? '*, employee_compensation(*)' : '*';
      let q = supabase.from(def.table).select(select).eq('org_id', orgId);
      if (def.filter) q = def.filter(q);
      if (def.order) q = q.order(def.order, { ascending: !def.orderDesc, nullsFirst: false });
      const { data, error } = await q;
      if (error) {
        console.warn(`[orgStore] load ${name} failed:`, error.message);
        return [name, {}];
      }
      return [name, keyById(data, def.fromRow)];
    }));
    for (const [name, section] of results) _cache[name] = section;

    await Promise.all([hydrateNotificationReads(), finDocsLoaded]);

    _loaded = true;
    persistToLS();
    return profile;
  },

  getOrgId: () => _orgId,

  /** The caller's role in the active org ('owner', 'member', …), or null. */
  getRole: () => _cache._role || null,

  /** Whether the caller's role holds `action` on `resource` · for showing and
      hiding controls only; the database decides. */
  can: (resource, action = 'view') => canDo(resource, action),

  /** Re-read one section from the server and tell its listeners. */
  /** Re-read invoices, quotations and proformas (with lines and payments). */
  async refreshFinDocs() {
    if (!_orgId) return;
    await hydrateFinancialDocuments(_orgId);
    persistToLS();
  },

  async refreshSection(section) {
    const def = SECTIONS[section];
    if (!_orgId || !def) return {};
    if (!sectionAllowed(def)) { _cache[section] = {}; notifySection(section); return {}; }
    let q = supabase.from(def.table).select('*').eq('org_id', _orgId);
    if (def.filter) q = def.filter(q);
    if (def.order) q = q.order(def.order, { ascending: !def.orderDesc, nullsFirst: false });
    const { data, error } = await q;
    if (error) throw error;
    _cache[section] = keyById(data, def.fromRow);
    persistToLS();
    notifySection(section);
    return _cache[section];
  },
  isLoaded: () => _loaded,
  getCache: () => _cache,
  getProfile: () => _cache._profile || {},

  // usage_counters. Document counts are maintained by app.bump_usage() on
  // insert and delete; ai_messages by the server on each AI call.
  getUsage: () => _cache._usage || {},

  /** Re-read after something the server counts. An AI message, notably. */
  async refreshUsage() {
    if (!_orgId) return {};
    const { data, error } = await supabase
      .from('usage_counters').select('*').eq('org_id', _orgId).maybeSingle();
    if (error) {
      console.warn('[orgStore] usage refresh failed:', error.message);
      return _cache._usage || {};
    }
    _cache._usage = data || {};
    persistToLS();
    return _cache._usage;
  },

  getSection(section) {
    const data = _cache[section];
    if (data !== undefined && data !== null) return data;
    return SINGLETONS[section] ? SINGLETONS[section].empty() : {};
  },

  getSectionAsList(section) {
    const data = _cache[section];
    if (!data || typeof data !== 'object') return [];
    return Object.entries(data).map(([key, val]) => ({
      id: key,
      ...(typeof val === 'object' && val !== null ? val : {}),
    }));
  },

  getItem(section, id) {
    return (_cache[section] || {})[id] || null;
  },

  async updateProfile(updates) {
    if (!_orgId) return;
    Object.assign(_cache._profile, updates);
    _cache._profile.id = _orgId;
    persistToLS();

    const { org, banking, secrets } = splitProfileUpdates(updates);

    // The writes touch separate tables, so they run side by side rather than
    // one after another.
    const writes = [];
    if (Object.keys(org).length) writes.push((async () => {
      let { error } = await supabase.from('organizations').update(org).eq('id', _orgId);
      // state and currency arrive with 0091. Until a database has it, PostgREST
      // rejects the whole update for the unknown column, which would block every
      // profile save. Save the rest; the cache above still holds both, so the
      // app shows the chosen currency on this browser meanwhile.
      if (error && error.code === 'PGRST204' && /'(state|currency)'/.test(error.message || '')) {
        const { state: _state, currency: _currency, ...rest } = org;
        ({ error } = Object.keys(rest).length
          ? await supabase.from('organizations').update(rest).eq('id', _orgId)
          : { error: null });
      }
      if (error) throw error;
    })());
    if (Object.keys(banking).length) writes.push((async () => {
      const { error } = await supabase.from('org_banking')
        .upsert({ org_id: _orgId, ...banking }, { onConflict: 'org_id' });
      if (error) throw error;
    })());
    if (Object.keys(secrets).length) writes.push((async () => {
      // org_secrets has no client policy at all, so this cannot be written from
      // the browser. It goes through the server, which holds the encryption key.
      await saveSecretsViaServer(secrets);
      // Never keep secrets in the local cache or localStorage.
      for (const k of SECRET_FIELDS) delete _cache._profile[k];
      persistToLS();
    })());
    const results = await Promise.allSettled(writes);
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
  },

  async addItem(section, data) {
    if (!_orgId) throw new Error('[orgStore] No orgId set');
    const def = SECTIONS[section];
    if (!def) throw new Error(`[orgStore] Unknown section: ${section}`);

    const row = stripNulls({ ...def.toRow(data), org_id: _orgId });

    // records/financial_documents carry a gap-free per-org, per-type, per-year
    // number allocated atomically by the DB. The old client-side nextId()
    // counted existing rows, so it reissued numbers after a delete and raced
    // between concurrent clients.
    if (def.needsDocNumber && !row.doc_number) {
      row.doc_number = await nextDocumentNumber(row.type);
    }

    const { data: inserted, error } = await supabase
      .from(def.table).insert(row).select().single();
    if (error) throw error;

    const item = def.fromRow(inserted);
    if (!_cache[section]) _cache[section] = {};
    _cache[section][item.id] = item;
    bumpWrite(section);
    persistToLS();
    notifySection(section);

    if (section === 'employees' || section === 'ex_employees') {
      await saveCompensation(item.id, data);
    }
    if (section === 'income_entries') await refreshClientInvoices([item.client_id]).catch(() => {});
    return item;
  },

  async setItem(section, id, data) {
    if (!_orgId) return;
    const def = SECTIONS[section];
    if (!def) return;

    const row = stripNulls(def.toRow(data));
    const { data: updated, error } = await supabase
      .from(def.table).update(row).eq('id', id).select().single();
    if (error) throw error;

    const item = def.fromRow(updated);
    if (!_cache[section]) _cache[section] = {};
    _cache[section][id] = item;
    persistToLS();
    notifySection(section);

    if (section === 'employees' || section === 'ex_employees') {
      await saveCompensation(id, data);
    }
  },

  async updateItem(section, id, updates) {
    if (!_orgId) return;
    const def = SECTIONS[section];
    if (!def) return;

    // Optimistic cache write first so the UI updates without waiting, matching
    // the old fire-and-forget behaviour.
    if (!_cache[section]) _cache[section] = {};
    const before = _cache[section][id];
    const merged = { ...(before || {}), ...updates };
    _cache[section][id] = merged;
    bumpWrite(section);
    persistToLS();
    notifySection(section);

    const row = stripNulls(def.toRow(merged));
    const { data: updated, error } = await supabase
      .from(def.table).update(row).eq('id', id).select().single();
    if (error) {
      // The database refused (or RLS filtered the row away): put back what
      // is actually saved, so the screen never shows an edit that is not.
      if (_cache[section]) {
        if (before) _cache[section][id] = before; else delete _cache[section][id];
        persistToLS();
        notifySection(section);
      }
      throw error;
    }

    if (!_cache[section]) _cache[section] = {};
    // An employee read back carries no pay (employee_compensation): keep what
    // the cache had, or the amount disappears from the screen.
    const pay = (section === 'employees' || section === 'ex_employees') && merged
      ? Object.fromEntries(['stipend', 'salary', 'currency', 'isPaid', 'paymentFrequency']
        .filter((k) => k in merged).map((k) => [k, merged[k]]))
      : {};
    _cache[section][id] = { ...pay, ...def.fromRow(updated) };
    bumpWrite(section);
    persistToLS();
    notifySection(section);
    if (section === 'income_entries') {
      await refreshClientInvoices([before?.client_id, updated?.client_id]).catch(() => {});
    }

    // Pay lives in employee_compensation; without this an edited salary was
    // shown, then lost on reload. Only when the edit itself carries pay.
    if ((section === 'employees' || section === 'ex_employees')
      && ('stipend' in updates || 'salary' in updates)) {
      await saveCompensation(id, merged, { strict: true });
    }
  },

  // `options.reason` fills employees.exit_reason, which existed from the start
  // and had no writer. Every archived employee left without a recorded reason.
  // `options.exitedAt` backdates the exit to the real last working day.
  async removeItem(section, id, options = {}) {
    if (!_orgId) return;
    const def = SECTIONS[section];
    if (!def) return;

    const before = _cache[section]?.[id];
    if (_cache[section]) {
      delete _cache[section][id];
      bumpWrite(section);
      persistToLS();
      notifySection(section);
    }
    // A refused delete puts the row back, so it does not look gone until reload.
    const restore = (error) => {
      if (before && _cache[section]) {
        _cache[section][id] = before;
        persistToLS();
        notifySection(section);
      }
      throw error;
    };

    // An "ex-employee" is not a deletion: keep the row so tasks and documents
    // that reference the employee keep their foreign key.
    if (section === 'employees') {
      const { error } = await supabase.from('employees')
        .update({
          exited_at: options.exitedAt || nowIso(),
          exit_reason: nn(options.reason),
        }).eq('id', id);
      if (error) restore(error);
      // The database closed their latest stint (0123).
      orgStore.refreshSection('employment_stints').catch(() => {});
      return;
    }

    const { data: gone, error } = await supabase.from(def.table).delete().eq('id', id).select('id');
    if (error) restore(error);
    // RLS turns a refused delete into "deleted nothing" with no error. Nothing
    // deleted while the row is still readable means it was refused; a row that
    // is no longer there (a cascade got it first) is simply gone.
    if (Array.isArray(gone) && gone.length === 0) {
      const { data: still } = await supabase.from(def.table).select('id').eq('id', id).maybeSingle();
      if (still) restore(Object.assign(new Error('Your role cannot delete this. Nothing was deleted.'), { code: '42501' }));
    }
    // A credit saved from an invoice's Mark Paid is also the payment on the
    // invoice: that goes with it, so the invoice is owed again.
    if (section === 'income_entries' && before?.document_id) {
      const { error: payErr } = await supabase.from('payments').delete()
        .eq('document_id', before.document_id).eq('note', receiptNote(id));
      if (payErr) throw payErr;
      await refreshFinDoc(before.document_id).catch(() => {});
    }
    // What the receipt paid of the client's invoices is owed again (0110).
    if (section === 'income_entries' && before?.client_id) {
      await refreshClientInvoices([before.client_id]).catch(() => {});
    }
  },

  // Someone who left and is joining again keeps their record, same id, same
  // Employee ID: rather than getting a second row (the email and the ID would
  // both clash with the one they left behind). The exit is cleared and the new
  // details (role, department, start date …) laid over what was kept. Portal
  // access is not given back: the exit removed the membership (0029), so they
  // are invited again like anyone new.
  async rejoinEmployee(id, updates = {}) {
    if (!_orgId) throw new Error('[orgStore] No orgId set');
    const before = _cache.ex_employees?.[id];
    const merged = { ...(before || {}), ...updates, endDate: null };
    // A department given by name must not lose to the id kept from before.
    if ('department' in updates && !('department_id' in updates)) merged.department_id = undefined;
    const { data: updated, error } = await supabase.from('employees')
      .update({ ...stripNulls(employeeToRow(merged)), exited_at: null, exit_reason: null })
      .eq('id', id).select().single();
    if (error) throw error;

    if (_cache.ex_employees) delete _cache.ex_employees[id];
    if (!_cache.employees) _cache.employees = {};
    // The row read back carries no pay (employee_compensation): keep theirs.
    const pay = Object.fromEntries(['stipend', 'salary', 'currency', 'isPaid', 'paymentFrequency']
      .filter((k) => k in merged).map((k) => [k, merged[k]]));
    _cache.employees[id] = { ...pay, ...employeeFromRow(updated) };
    bumpWrite('employees');
    bumpWrite('ex_employees');
    persistToLS();
    notifySection('employees');
    notifySection('ex_employees');
    // The database reopened their stint, or began a new one (0123).
    orgStore.refreshSection('employment_stints').catch(() => {});
    return _cache.employees[id];
  },

  /**
   * An owner or admin changes someone's Employee ID (0102), current or
   * ex-employee alike. Only the ID is written; the database keeps it unique
   * (employees_org_code_idx) and refuses anyone but an owner or admin.
   */
  async setEmployeeCode(id, code) {
    if (!_orgId) throw new Error('[orgStore] No orgId set');
    const value = String(code || '').trim();
    if (!value) throw new Error('Enter an Employee ID.');
    const { error } = await supabase.from('employees').update({ employee_code: value }).eq('id', id);
    if (error) {
      if (error.code === '23505') throw new Error(`${value} is already someone else's Employee ID.`);
      throw error;
    }
    for (const section of ['employees', 'ex_employees']) {
      if (_cache[section]?.[id]) {
        _cache[section][id] = { ..._cache[section][id], employee_code: value };
        bumpWrite(section);
        notifySection(section);
      }
    }
    persistToLS();
  },

  async setSection(section, value) {
    const singleton = SINGLETONS[section];
    if (!singleton) {
      console.warn(`[orgStore] setSection is only supported for ${Object.keys(SINGLETONS).join(', ')} · ` +
        `use addItem/updateItem/removeItem for '${section}'.`);
      return;
    }
    _cache[section] = value;
    persistToLS();
    notifySection(section);

    const { error } = await supabase.from(singleton.table)
      .upsert({ org_id: _orgId, [singleton.column]: value }, { onConflict: 'org_id' });
    if (error) throw error;
  },

  // Supabase Realtime replaces the Firestore onSnapshot listener. Same
  // signature, same unsubscribe contract.
  //
  // The callback fires immediately with the current data (from the hydrated
  // cache when there is one, then again once the server answers) and after
  // that on every realtime change. Callers gate a `loading` flag on the first
  // call, so a listener that only spoke on changes left them spinning forever.
  listenSection(section, callback) {
    if (!_orgId) return () => {};

    const singleton = SINGLETONS[section];
    const def = SECTIONS[section];
    // fin_docs spans two tables and is hydrated by its own loader.
    const isFinDocs = section === 'fin_docs';
    const table = isFinDocs ? 'financial_documents' : (singleton ? singleton.table : def?.table);
    if (!table) {
      // Unknown section: answer once with nothing so callers gating a
      // `loading` flag on the first callback resolve instead of spinning.
      console.warn(`[orgStore] listenSection: unknown section '${section}'`);
      callback({});
      return () => {};
    }

    // A section the caller may not read is answered once, empty, and never
    // requested or subscribed to.
    if (def && !sectionAllowed(def)) {
      callback({});
      return () => {};
    }

    let stopped = false;
    const emit = (value) => { if (!stopped) callback(value); };
    // Local mutations push straight to this listener, so the tab that made the
    // change repaints immediately instead of waiting on a realtime echo.
    const unsubscribeLocal = subscribeSection(section, emit);

    const fetchSection = async () => {
      if (isFinDocs) {
        await hydrateFinancialDocuments(_orgId);
        persistToLS();
        return _cache.fin_docs || {};
      }
      if (singleton) {
        const { data, error } = await supabase.from(singleton.table)
          .select(singleton.column).eq('org_id', _orgId).maybeSingle();
        if (error) throw error;
        const value = data?.[singleton.column] ?? singleton.empty();
        _cache[section] = value;
        persistToLS();
        return value;
      }
      const select = def.table === 'employees' ? '*, employee_compensation(*)' : '*';
      // A write made while the read was in flight makes its answer stale; read
      // again (a few times at most) instead of overwriting the newer cache.
      for (let attempt = 0; ; attempt += 1) {
        const seq = _writeSeq[section] || 0;
        let q = supabase.from(def.table).select(select).eq('org_id', _orgId);
        if (def.filter) q = def.filter(q);
        if (def.order) q = q.order(def.order, { ascending: !def.orderDesc, nullsFirst: false });
        const { data, error } = await q;
        if (error) throw error;
        if ((_writeSeq[section] || 0) !== seq && attempt < 3) continue;
        const next = keyById(data, def.fromRow);
        _cache[section] = next;
        persistToLS();
        return next;
      }
    };

    const refresh = async () => {
      try {
        emit(await fetchSection());
      } catch (err) {
        console.warn(`[orgStore] listenSection ${section} refresh failed:`, err.message);
        // Never leave the caller waiting: hand back whatever the cache holds.
        emit(_cache[section] ?? (singleton ? singleton.empty() : {}));
      }
    };

    // Instant paint from the hydrated cache, then the authoritative read.
    if (_cache[section] !== undefined && _cache[section] !== null) emit(_cache[section]);
    refresh();

    const channel = supabase
      .channel(`org:${_orgId}:${section}:${++_channelSeq}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table, filter: `org_id=eq.${_orgId}` },
        () => { refresh(); })
      .subscribe();

    const unsubscribe = () => {
      stopped = true;
      unsubscribeLocal();
      supabase.removeChannel(channel);
    };
    _channels.push(unsubscribe);
    return unsubscribe;
  },

  // ── Financial documents ────────────────────────────────────────────────────
  // Kept off the generic section machinery because they span two tables and
  // their money columns are computed by triggers rather than written.

  async saveFinDoc(data) {
    if (!_orgId) throw new Error('[orgStore] No orgId set');

    const type = data.type;
    const row = stripNulls({ ...finDocToRow(data), org_id: _orgId });
    if (!row.doc_number) row.doc_number = await nextDocumentNumber(type);

    const { data: inserted, error } = await supabase
      .from('financial_documents').insert(row).select().single();
    if (error) throw error;

    await replaceLineItems(inserted.id, data.items);
    return await refreshFinDoc(inserted.id);
  },

  async updateFinDoc(id, updates) {
    if (!_orgId) return null;
    const existing = _cache.fin_docs?.[id] || {};
    const merged = { ...existing, ...updates };
    // finDocToRow() prefers the column name over the form's alias. The cached
    // document carries both, so a form edit (enableGst: false) would lose to
    // the stale cached column (gst_enabled: true) unless the column goes.
    const ALIASES = [['enableGst', 'gst_enabled'], ['gstRate', 'gst_rate'],
      ['isInterState', 'is_inter_state'], ['discountType', 'discount_type'],
      ['discountValue', 'discount_value']];
    for (const [alias, column] of ALIASES) {
      if (alias in updates && !(column in updates)) delete merged[column];
    }
    if ('discount' in updates) {
      if (!('discount_type' in updates)) delete merged.discount_type;
      if (!('discount_value' in updates)) delete merged.discount_value;
      if (!('discountType' in updates)) delete merged.discountType;
      if (!('discountValue' in updates)) delete merged.discountValue;
    }

    // doc_number can be changed to anything (0107); only a deliberate change
    // is sent, and unique(org_id, doc_number) refuses one already used.
    const row = stripNulls(finDocToRow(merged));
    const renamed = typeof updates.doc_number === 'string' && updates.doc_number.trim()
      && updates.doc_number.trim() !== existing.doc_number;
    if (renamed) row.doc_number = updates.doc_number.trim();
    else delete row.doc_number;

    const { error } = await supabase
      .from('financial_documents').update(row).eq('id', id);
    if (error) throw error;

    if (updates.items) await replaceLineItems(id, updates.items);
    return await refreshFinDoc(id);
  },

  // Where a document stands in the versioning lifecycle (0064), read fresh:
  // the cache may predate the send. A document that was never sent is edited
  // in place; one that was sent can only change by publishing a new version.
  async finDocVersionState(id) {
    const { data, error } = await supabase
      .from('financial_documents')
      .select('status, revision, current_version_id, locked_version_id')
      .eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      status: data.status,
      revision: data.revision,
      published: !!data.current_version_id,
      locked: !!data.locked_version_id,
    };
  },

  // Publish an edit to a sent quotation or proforma as its next version, in
  // one transaction: document_publish_version() applies the change, snapshots
  // it as v(N+1), and puts the document back in front of the client as 'sent'.
  // Writing the row directly is refused by the database (DOCUMENT_VERSIONED).
  async publishFinDocVersion(id, data, summary) {
    if (!_orgId) throw new Error('[orgStore] No orgId set');
    const changes = stripNulls(finDocToRow(data));
    // Identity and lifecycle are the database's; the RPC ignores them anyway.
    for (const key of ['type', 'status', 'revision', 'doc_number']) delete changes[key];
    // A failed client lookup leaves customer_id null; that must not unlink
    // the client the document already has.
    if (changes.customer_id == null) delete changes.customer_id;

    const { error } = await supabase.rpc('document_publish_version', {
      p_document_id: id,
      p_changes: changes,
      p_line_items: Array.isArray(data.items) ? lineItemRows(data.items) : null,
      p_summary: summary || null,
    });
    if (error) throw error;
    return await refreshFinDoc(id);
  },

  async deleteFinDoc(id) {
    if (_cache.fin_docs) {
      delete _cache.fin_docs[id];
      persistToLS();
      notifySection('fin_docs');
    }
    const { error } = await supabase.from('financial_documents').delete().eq('id', id);
    if (error) throw error;
  },

  // ── Payments ───────────────────────────────────────────────────────────────
  //
  // financial_documents.amount_paid and the paid/partially_paid status are
  // computed by app.recompute_amount_paid() from CONFIRMED payment rows, so
  // none of these write a status: they write the ledger and read the document
  // back. Marking an invoice paid by setting the status alone, which is what
  // the app did: left amount_paid at 0 forever and made partially_paid
  // unreachable.

  /**
   * @param {object} p
   * @param {string} p.documentId
   * @param {number} p.amount        must be > 0 (check constraint)
   * @param {boolean} p.confirmed    false records an unverified claim
   * @param {boolean} p.bySubmitter  true when the recipient claimed it via the portal
   */
  async addPayment({ documentId, amount, paidOn, method, reference, note,
    confirmed = true, bySubmitter = false }) {
    if (!_orgId) throw new Error('[orgStore] No orgId set');
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error('A payment amount must be greater than zero.');
    }

    const { data: { user } } = await supabase.auth.getUser();

    const { data, error } = await supabase.from('payments').insert({
      org_id: _orgId,
      document_id: documentId,
      amount: value,
      paid_on: date(paidOn) || date(nowIso()),
      method: nn(method),
      reference: nn(reference),
      note: nn(note),
      submitted_by_recipient: bySubmitter,
      confirmed_at: confirmed ? nowIso() : null,
      confirmed_by: confirmed ? (user?.id || null) : null,
    }).select().single();
    if (error) throw error;

    await refreshFinDoc(documentId);
    return data;
  },

  /**
   * The payment on an invoice that a ledger credit (Mark Paid) stands for,
   * written again from the credit: whatever it was replaced by what it is now.
   */
  async syncReceiptPayment(entryId, documentId, { amount, paidOn, method, reference }) {
    const { error } = await supabase.from('payments').delete()
      .eq('document_id', documentId).eq('note', receiptNote(entryId));
    if (error) throw error;
    return orgStore.addPayment({ documentId, amount, paidOn, method, reference, note: receiptNote(entryId) });
  },

  /** Turns a recipient's claim into money on the books. Admin-only under RLS. */
  async confirmPayment(paymentId, documentId) {
    const { data: { user } } = await supabase.auth.getUser();

    const { error } = await supabase.from('payments')
      .update({ confirmed_at: nowIso(), confirmed_by: user?.id || null })
      .eq('id', paymentId);
    if (error) throw error;

    return await refreshFinDoc(documentId);
  },

  async deletePayment(paymentId, documentId) {
    const payment = (_cache.fin_docs?.[documentId]?.payments || []).find((p) => p.id === paymentId);
    // A share of a client's receipt is worked out by the database from the
    // receipt (0110); deleting it here would only see it put back.
    if (isReceiptShare(payment)) {
      throw new Error('This was paid by a receipt on the Client ledger. Edit or delete that receipt there.');
    }
    const { error } = await supabase.from('payments').delete().eq('id', paymentId);
    if (error) throw error;
    // A receipt recorded from the ledger (Mark Paid) is that credit too.
    const entryId = linkedEntryOf(payment);
    if (entryId && _cache.income_entries?.[entryId]) await orgStore.removeItem('income_entries', entryId);
    return await refreshFinDoc(documentId);
  },

  clear() {
    _channels.forEach((unsub) => { try { unsub(); } catch { /* already gone */ } });
    _channels = [];
    _subs.clear();
    _orgId = null;
    _cache = {};
    _loaded = false;
  },
};

// ─── Internals that need the module state ─────────────────────────────────────

async function nextDocumentNumber(type) {
  const { data, error } = await supabase.rpc('next_document_number', {
    p_org: _orgId,
    p_type: type,
  });
  if (error) throw error;
  return data;
}

// Pay is split into employee_compensation so a member or viewer cannot read it.
// A non-admin write is rejected by RLS. On a new employee that is not fatal
// (the person is already saved); on an edit (`strict`) it is reported.
async function saveCompensation(employeeId, data, { strict = false } = {}) {
  const amount = data?.stipend ?? data?.salary;
  if (amount === undefined || amount === null || amount === '') return;

  const { error } = await supabase.from('employee_compensation').upsert({
    employee_id: employeeId,
    org_id: _orgId,
    is_paid: bool(data.isPaid, true),
    amount: num(amount, 0),
    currency: (data.currency || baseCurrency()).slice(0, 3).toUpperCase(),
    payment_frequency: data.paymentFrequency || 'Monthly',
  }, { onConflict: 'employee_id' });

  // A pay figure that was typed and not saved is reported, not swallowed: the
  // form used to say "updated" while the amount went nowhere.
  if (error) {
    if (strict) throw new Error(`Pay was not saved: ${error.message}`);
    console.warn('[orgStore] compensation not saved:', error.message);
    return;
  }

  // The employee row read back after a write carries no pay (it is another
  // table), so the cache is given what was just saved, or the form and the
  // registry show the old amount (or none) until a reload.
  for (const section of ['employees', 'ex_employees']) {
    const cur = _cache[section]?.[employeeId];
    if (!cur) continue;
    _cache[section][employeeId] = {
      ...cur,
      stipend: num(amount, 0), salary: num(amount, 0),
      currency: (data.currency || baseCurrency()).slice(0, 3).toUpperCase(),
      isPaid: bool(data.isPaid, true), paymentFrequency: data.paymentFrequency || 'Monthly',
    };
    persistToLS();
    notifySection(section);
  }
}

// Notification read state is per-user now. Under Firebase one person opening a
// notification marked it read for the whole organization.
async function hydrateNotificationReads() {
  const ids = Object.keys(_cache.fin_notifs || {});
  if (ids.length === 0) return;

  const { data, error } = await supabase
    .from('notification_reads').select('notification_id').in('notification_id', ids);
  if (error) return;

  const read = new Set((data || []).map((r) => r.notification_id));
  for (const id of ids) _cache.fin_notifs[id].read = read.has(id);
}

// financial_documents keeps its line items in a child table, and its money
// columns are computed by triggers. Rebuild the flat `items` array the forms
// expect when reading.
async function hydrateFinancialDocuments(orgId) {
  const { data: docs, error } = await supabase
    .from('financial_documents')
    .select('*, document_line_items(*), payments(*)')
    .eq('org_id', orgId)
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('[orgStore] load fin_docs failed:', error.message);
    _cache.fin_docs = {};
    return;
  }
  _cache.fin_docs = keyById(docs, financialDocFromRow);
}

// Row → app shape for invoices, quotations and proformas: src/shared/finDocs.js,
// shared with EdgeAI's server-side conversions.
export { financialDocFromRow };

// Columns the database owns. subtotal, discount_amount, taxable_amount,
// gst_amount and grand_total are recomputed by app.recompute_document_totals()
// from the line items; amount_paid by app.recompute_amount_paid() from confirmed
// payments. Writing them from the client would be silently overwritten at best.
// The financial_documents row and its line items are built in
// src/shared/finDocs.js, shared with EdgeAI's server-side drafts, so the two
// can never disagree about which column a form field lands in.
const finDocToRow = (i) => finDocToRowShared(i, { signaturePath: _cache._profile?.signature_path });

// Line items are replaced wholesale: the forms hand back the entire array, and
// unique(document_id, position) makes an in-place diff more trouble than it is
// worth. Deleting them re-fires the totals trigger, so ordering matters.
async function replaceLineItems(documentId, items) {
  if (!Array.isArray(items)) return;

  // New lines go in before the old ones come out. Deleting first drops the
  // trigger-computed grand_total to 0 in between, which a document with
  // payments refuses (fin_docs_paid_lte_total: amount_paid <= grand_total).
  // unique (document_id, position) means the new lines can't take the old
  // ones' positions while those still exist, so they go in after the last
  // old line and are numbered back from 0 once the old lines are gone.
  const { data: old, error: oldErr } = await supabase
    .from('document_line_items').select('id, position').eq('document_id', documentId);
  if (oldErr) throw oldErr;
  const base = (old || []).reduce((m, r) => Math.max(m, (r.position ?? 0) + 1), 0);

  const rows = lineItemRows(items).map((row, i) => ({
    ...row, document_id: documentId, org_id: _orgId, position: base + i,
  }));

  let added = [];
  if (rows.length) {
    const { data, error } = await supabase
      .from('document_line_items').insert(rows).select('id, position');
    if (error) throw error;
    added = (data || []).slice().sort((a, b) => a.position - b.position);
  }

  if (old?.length) {
    const { error: delErr } = await supabase
      .from('document_line_items').delete().in('id', old.map((r) => r.id));
    if (delErr) throw delErr;
  }

  // Back to 0..n-1, lowest first: each target position is free by then (the
  // old lines are gone and every new line below it has already moved).
  if (base > 0) {
    for (let i = 0; i < added.length; i++) {
      const { error } = await supabase
        .from('document_line_items').update({ position: i }).eq('id', added[i].id);
      if (error) throw error;
    }
  }
}

// Read the row back after writing so the trigger-computed totals reach the cache.
async function refreshFinDoc(id) {
  const beforeClient = _cache.fin_docs?.[id]?.customer_id || null;
  const { data, error } = await supabase
    .from('financial_documents')
    .select('*, document_line_items(*), payments(*)').eq('id', id).single();
  if (error) throw error;

  const item = financialDocFromRow(data);
  if (!_cache.fin_docs) _cache.fin_docs = {};
  _cache.fin_docs[id] = item;
  persistToLS();
  notifySection('fin_docs');
  // The client's receipts are laid over their invoices oldest first (0110), so
  // a change to one invoice can move what the client's other invoices are paid.
  if (item.type === 'invoice') {
    await refreshClientInvoices([beforeClient, item.customer_id]).catch(() => {});
  }
  return item;
}

/**
 * Every invoice of these clients, read again. A receipt from a client is laid
 * over their invoices by the database (0110): after a receipt or an invoice of
 * theirs changes, what each invoice has been paid (and its status) may have.
 */
async function refreshClientInvoices(clientIds) {
  const ids = [...new Set((clientIds || []).filter(Boolean))];
  if (!_orgId || ids.length === 0) return;
  const { data, error } = await supabase
    .from('financial_documents')
    .select('*, document_line_items(*), payments(*)')
    .eq('org_id', _orgId).eq('type', 'invoice').in('customer_id', ids);
  if (error) throw error;
  if (!_cache.fin_docs) _cache.fin_docs = {};
  (data || []).forEach((r) => { _cache.fin_docs[r.id] = financialDocFromRow(r); });
  persistToLS();
  notifySection('fin_docs');
}

// org_secrets is unreadable and unwritable by every client role, by design.
// The server holds the AES key and does the encryption.
async function saveSecretsViaServer(secrets) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not signed in');

  const res = await fetch('/api/org-secrets', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ org_id: _orgId, secrets }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Could not save email credentials');
  }
}

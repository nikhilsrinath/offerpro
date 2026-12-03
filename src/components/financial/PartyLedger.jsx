import { useCallback, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Scale, FilePlus, Receipt, HandCoins, Wallet } from 'lucide-react';
import { Stat } from './financeUi';
import { useSection, money } from './financeHooks';
import CashEntryModal from './CashEntryModal';
import ClientInvoicePanel from './ClientInvoicePanel';
import { useInvoiceActions } from './invoiceActions';
import { RecordMoneyCard } from './CashBook';
import { blank, PAID_TO } from './cashEntry';
import { useT } from '../ui/edgeUtils';
import { pickerFor } from '../../services/projectService';
import { ProjectLedger } from '../projects/ProjectFinance';
import { initialQuery } from '../../services/urlQuery';
import { LedgerBar } from './ledgerBar';
import { projectChoices, useLedgerPeriod } from './ledgerPeriod';

// The Client General Ledger's two buttons, named for what they do there.
const CLIENT_LABELS = {
  in: {
    label: 'Create/Upload Client Invoice', icon: FilePlus,
    note: 'Create a sales invoice or upload an externally generated invoice. Capture client, invoice number, dates, line items, revenue account, tax, currency, and payment terms.',
  },
  out: {
    label: 'Record Receipt', icon: HandCoins,
    note: 'Match money received against one or more invoices. Support partial receipts, multiple-invoice allocations, bank references, and unapplied customer advances.',
  },
};

/**
 * The Client General Ledger: Clients' (company-wide) and a project's Client
 * group's (with `projectId`). The Company Ledger was folded into it
 * (2026-10-25): an invoice is the debit, what the client owes; a receipt (a
 * General Ledger entry, or a payment recorded on the invoice in Billing) is
 * the credit; the balance is what is still outstanding.
 *
 * Nothing here is its own data: it is the same ledger as Financials', kept to
 * a client's rows (ProjectLedger `party`), so an entry edited or deleted here
 * changes everywhere.
 */
export default function PartyLedger({ party = 'client', projectId = null, onOpen }) {
  const t = useT();
  const clients = useSection('customers');
  const projects = useSection('projects');
  const clientLinks = useSection('project_clients');
  const income = useSection('income_entries');
  const expenses = useSection('expenses');

  const project = projectId ? projects.find((p) => p.id === projectId) || null : null;

  const [search, setSearch] = useState(initialQuery);
  const [view, setView] = useState('all');
  const period = useLedgerPeriod();
  const [partyId, setPartyId] = useState('all');
  // Company-wide: 'all', 'general' (on no project) or one project's id.
  const [projectFilter, setProjectFilter] = useState('all');
  const filterProject = !projectId && projectFilter !== 'all' && projectFilter !== 'general'
    ? projects.find((p) => p.id === projectFilter) || null : null;
  const startOn = projectId || filterProject?.id || null;
  const [totals, setTotals] = useState(null);
  const [entry, setEntry] = useState(null);
  const [invoicing, setInvoicing] = useState(false);

  // Inside a project the filter lists only its clients.
  const choices = useMemo(() => {
    if (!projectId) return clients;
    const ids = new Set(clientLinks.filter((l) => l.project_id === projectId).map((l) => l.client_id));
    if (project?.client_id) ids.add(project.client_id);
    return clients.filter((c) => ids.has(c.id));
  }, [projectId, project, clients, clientLinks]);
  const chosen = partyId === 'all' ? '' : partyId;
  // Filtered to Miscellaneous or Internal Purpose (0118), not a client.
  const chosenOther = chosen.startsWith('paid_to:') ? chosen.slice('paid_to:'.length) : '';
  // A new receipt is from the client filtered to; in a project, its client.
  const forClient = (chosenOther ? '' : chosen) || (project || filterProject)?.client_id || '';
  // An invoice row's View Invoice, Edit, Cancel Invoice and Delete.
  const invoiceActions = useInvoiceActions({ projectId, clients: choices });

  const freshEntry = useCallback((direction) => ({
    ...blank(direction),
    ...(startOn ? { _picker: pickerFor(startOn) } : {}),
    ...(chosenOther ? { client_id: '', paid_to: chosenOther } : { client_id: forClient }),
  }), [startOn, forClient, chosenOther]);

  // Create/Upload Client Invoice asks which (ClientInvoicePanel); Record
  // Receipt is money in from the client.
  const record = (side) => {
    if (side === 'in') setInvoicing(true);
    else setEntry(freshEntry('in'));
  };
  const editEntry = (direction, id) => {
    const r = (direction === 'in' ? income : expenses).find((x) => x.id === id);
    if (r) setEntry({ ...r, direction, date: r.date || r.received_on || r.incurred_on });
  };

  // Logs: what was recorded with a client, the newest first.
  const logs = useMemo(() => {
    const ids = projectId ? new Set(choices.map((c) => c.id)) : null;
    const mine = (e) => !!e.client_id && !e.vendor_id && (!ids || ids.has(e.client_id));
    // Money in from no client (0118) is recorded here too.
    const other = (e) => !e.client_id && !e.vendor_id && !!e.paid_to;
    return [
      ...income.filter((e) => mine(e) || other(e)).map((e) => ({ ...e, direction: 'in', day: e.date || e.received_on })),
      ...expenses.filter((e) => mine(e) && !e.employee_id).map((e) => ({ ...e, direction: 'out', day: e.date || e.incurred_on })),
    ].sort((a, b) => String(b.day).localeCompare(String(a.day)));
  }, [income, expenses, projectId, choices]);

  const toolbar = (
    <LedgerBar search={search} onSearch={setSearch} view={view} onView={setView} period={period}
      placeholder="Search client, invoice no., receipt no..."
      views={[['due', 'Outstanding invoices'], ['advance', 'Received in advance'], ['gst', 'GST invoices'], ['other', 'Other money inward']]}
      selects={[
        !projectId && { label: 'Filter by project', value: projectFilter, onChange: setProjectFilter, options: projectChoices(projects, projectFilter) },
        {
          label: 'Filter by client', value: partyId, onChange: setPartyId,
          options: [['all', 'All clients'], ['paid_to:misc', PAID_TO.misc], ['paid_to:internal', PAID_TO.internal],
            ...choices.filter((p) => !p.archived_at || p.id === partyId).map((p) => [p.id, p.name])],
        },
      ].filter(Boolean)} />
  );
  const ledgerProps = {
    party, partyId: chosen || null, onEdit: editEntry, onTotals: setTotals, onOpen, toolbar, invoices: invoiceActions,
    only: 'sales', here: 'client-general',
    narrow: { view, search, from: period.range.from, to: period.range.to },
    emptyText: search.trim() || view !== 'all' || chosen || period.preset !== 'all' ? 'Nothing matches these filters.' : undefined,
  };
  // Until the project is loaded; without it the ledger would be the company's.
  if (projectId && !project) return null;

  // An invoice is the debit side here, a receipt the credit.
  const flip = (side) => setView(view === side ? 'all' : side);
  // Narrowed to unpaid invoices, what is outstanding is what is still owed on them.
  const outstanding = view === 'due' ? totals?.due || 0 : totals?.balance || 0;
  // Owed, the tile opens the unpaid invoices; paid ahead, the clients who paid
  // beyond their invoices and every entry with them (ProjectLedger 'advance').
  const ahead = outstanding < 0;
  return (
    <div style={{ maxWidth: '100%' }}>
      <RecordMoneyCard t={t} scoped logs={logs} onRecord={record} style={{ marginBottom: 12 }} labels={CLIENT_LABELS} />

      <div className="prod-stats prod-stats--top">
        <Stat icon={<ArrowUpRight size={15} />} label="Invoiced" value={money(totals?.debit || 0, 2)}
          sub={view === 'out' ? 'Showing debit only' : undefined} onClick={() => flip('out')} />
        {/* The cash; TDS clients withheld (0124) settles what they owe too, and is said under it. */}
        <Stat icon={<ArrowDownLeft size={15} />} label="Received" value={money((totals?.credit || 0) - (totals?.tds || 0), 2)}
          sub={view === 'in' ? 'Showing credit only' : totals?.tds > 0.005 ? `+ ${money(totals.tds, 2)} TDS deducted` : undefined} onClick={() => flip('in')} />
        <Stat icon={<Scale size={15} />} label={ahead ? 'Received in Advance' : 'Outstanding'}
          value={money(Math.abs(outstanding), 2)} accent="var(--text-primary)"
          sub={view === 'due' ? 'Showing unpaid invoices only' : view === 'advance' ? 'Showing what was paid in advance' : undefined}
          onClick={() => flip(view === 'due' || view === 'advance' ? view : ahead ? 'advance' : 'due')} />
        <Stat icon={<Receipt size={15} />} label="GST on Invoices" value={money(totals?.tax || 0, 2)}
          sub={view === 'gst' ? 'Showing GST invoices only' : undefined} onClick={() => flip('gst')} />
        {/* Miscellaneous and Internal Purpose credits: listed, not counted against what clients owe. */}
        <Stat icon={<Wallet size={15} />} label="Other Money Inward" value={money(totals?.other || 0, 2)}
          sub={view === 'other' ? 'Showing other money inward only' : undefined} onClick={() => flip('other')} />
      </div>

      {projectId
        ? <ProjectLedger key={projectId} project={project} {...ledgerProps} />
        : filterProject ? <ProjectLedger key={filterProject.id} project={filterProject} {...ledgerProps} />
          : <ProjectLedger general={projectFilter === 'general'} {...ledgerProps} />}

      {entry && <CashEntryModal key={entry.id || `new-${entry.direction}`} entry={entry} fresh={freshEntry} projectId={projectId} party={party}
        onClose={() => setEntry(null)} />}
      {invoiceActions.dialogs}
      {invoicing && <ClientInvoicePanel clients={choices} clientId={forClient} projectId={projectId} startOn={startOn}
        onClose={() => setInvoicing(false)} />}
    </div>
  );
}

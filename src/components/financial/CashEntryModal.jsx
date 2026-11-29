import { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { orgStore } from '../../services/orgStore';
import { documentStore, docNumber } from '../../services/documentStore';
import { linkedPaymentOf } from '../../shared/invoiceReceipt.js';
import {
  PAYMENT_METHODS, TREATMENTS, methodLabel, categoryLabel, categoryOf, groupedCategories, loadFinanceCategories,
} from '../../services/financeCategories';
import { useToast } from '../shared/Toast';
import CountrySelect from '../shared/CountrySelect';
import PlaceOfSupplyInput from './PlaceOfSupplyInput';
import { Modal, ReceiptField } from './financeUi';
import { ledgerTypes } from './ledgerTypes';
import ProjectPicker from '../shared/ProjectPicker';
import VendorSelect from '../shared/VendorSelect';
import ClientSelect from '../shared/ClientSelect';
import { pickerFromAllocations, saveSplitFromPicker, friendlyError } from '../../services/projectService';
import { projectLabel } from '../../services/projectAnalytics';
import { money, useSection } from './financeHooks';
import { titleCase } from '../../utils/titleCase';
import {
  ADVANCE, VENDOR_PAY, PAID_TO, currencies, isForeign, GST_RATES, TDS_RATES, tdsOnCash, tdsOnInvoice, SECTION, billAllocationsOf, billBalance, billPickerOf, invoicePickerOf, blank, sym,
} from './cashEntry';
import { baseCurrency, currencySymbol } from '../../shared/currency.js';
import { confirmDialog } from '../../services/confirm';
import { monthName } from '../../shared/payroll';

// The payroll categories, and who each is paid to. 'Salaries' is the legacy key (0038).
const PAYROLL = { salaries: 'employee', Salaries: 'employee', intern_stipend: 'intern' };

/**
 * The money in / money out form, shared by the General Ledger and Purchase
 * Bills (whose "Record payment" opens it in place). `fresh(direction)` gives
 * the blank entry when the direction is switched, on a project's page it is
 * already the project's. With `projectId` "Paid to" lists the project's vendors.
 * With `onType` it is a Company Ledger Credit or Debit, its side already
 * chosen: picking the purchase bill's or Vendor Payment's Type hands over to
 * that form (`onType(label)`). On a Client or Vendor page (`party` 'client' or
 * 'vendor') a credit is from that side only, with no Client | Vendor switch.
 */
export default function CashEntryModal({ entry, fresh = blank, onClose, onType, projectId = null, party = null }) {
  const toast = useToast();
  const clients = useSection('customers');
  const vendors = useSection('vendors');
  const employees = useSection('employees');
  const products = useSection('products');
  const catalog = useSection('catalog');
  const departments = useSection('departments');
  const allocations = useSection('project_allocations');
  const projects = useSection('projects');
  const bills = useSection('purchase_invoices');
  const allExpenses = useSection('expenses');
  const docs = useSection('fin_docs');

  const [editing, setEditing] = useState(entry);
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [formError, setFormError] = useState('');

  // The category list is reference data loaded on first use; re-render once
  // it is in, for a form opened from a page that has not loaded it yet.
  const [, setReady] = useState(false);
  useEffect(() => { loadFinanceCategories().then(() => setReady(true)); }, []);

  const billAllocations = (billId) => billAllocationsOf(allocations, billId);

  /**
   * A bill payment's project split, from the bill's own: the same projects, in
   * the same proportions of what is being paid now.
   */
  const billPicker = (bill, amount) => billPickerOf(allocations, bill, amount);

  const nameOf = (list, id, key = 'name') => list.find((x) => x.id === id)?.[key] || '';
  const projectName = (id) => projectLabel(projects.find((p) => p.id === id)) || 'Project';

  const set = (k, v) => setEditing((e) => ({ ...e, [k]: v }));

  // The month a salary is for (pay_period, 0109): what the Payment tab's
  // "For" shows. A description written as "Salary <month> · <name>" follows it.
  const setPayMonth = (v) => setEditing((e) => {
    const description = v && /^Salary .+? · /.test(e.description || '')
      ? e.description.replace(/^Salary .+? · /, `Salary ${monthName(v)} · `) : e.description;
    return { ...e, pay_period: v ? `${v}-01` : null, description };
  });

  // A click outside (or Esc) asks before throwing away what was typed, and
  // always on Mark Paid, which opens already filled in from the invoice.
  // Cancel asks the same.
  const dirty = editing !== entry || !!entry.document_id;
  const leave = async () => {
    if (dirty && !(await confirmDialog({
      title: 'Close without saving?', message: 'What you have entered will be lost.',
      confirmLabel: 'Discard', cancelLabel: 'Keep editing',
    }))) return;
    onClose();
  };

  // Salaries and stipends are paid to people, not vendors: "Paid to" offers
  // employees (interns for a stipend) and stores the choice as employee_id.
  // Someone who has left is still offered when the entry already names them.
  const payroll = editing?.direction === 'out' && !editing?.purchase_invoice_id
    ? PAYROLL[editing.category] || null : null;
  const payees = payroll
    ? employees.filter((p) => p.id === editing.employee_id
      || (!p.exited_at && (payroll === 'intern') === (p.offerType === 'intern')))
    : [];

  // People & labour (salaries, wages, stipends …) carries no GST; it carries
  // TDS withheld from the pay instead (0103).
  const people = editing?.direction === 'out' && !editing?.purchase_invoice_id
    && categoryOf(editing.category)?.group_label === 'People & labour';

  // Money coming in carries no GST: it is charged on the invoice when it is
  // created. An older receipt saved with GST keeps its field so it can be fixed.
  const receiptNoGst = editing?.direction === 'in' && !(Number(entry?.tax_amount) > 0);
  // A vendor payment carries no GST either: the vendor's bill does.
  const vendorPayNoGst = editing?.direction === 'out' && VENDOR_PAY.has(editing?.category);

  // Payments are not accepted in EMIs, so EMI is only offered on money going
  // out (or on an older receipt that already says EMI).
  const methods = PAYMENT_METHODS.filter((m) => m.key !== 'emi'
    || editing?.direction !== 'in' || editing?.payment_method === 'emi');

  // A credit is from a client or from a vendor (a refund, 0098), never both.
  // `vendor_id` is only put on the entry once a vendor is involved, so a
  // credit from a client still saves on a database without the column.
  // A fresh credit from the Vendor ledger starts with vendor_id '' (chosen next).
  const [paidByVendor, setPaidByVendor] = useState(() => (party ? party === 'vendor'
    : entry?.direction === 'in' && entry?.vendor_id != null));
  const payFrom = (vendor) => {
    setPaidByVendor(vendor);
    setEditing((e) => (vendor
      ? { ...e, client_id: '', ...(e.paid_to !== undefined ? { paid_to: null } : {}) }
      : { ...e, ...('vendor_id' in e ? { vendor_id: '' } : {}) }));
  };

  // A debit to a vendor (VendorPaymentModal): Against Pending or Advance,
  // switchable on an edit. Only the category says which.
  const vendorPay = editing?.direction === 'out' && VENDOR_PAY.has(editing.category);
  const isAdvance = vendorPay && editing.category === ADVANCE;
  // Money out to no vendor (0117): Miscellaneous, or Internal Purpose (the
  // company's own spend, at an event say). Offered on the Vendor ledger, and on
  // any entry that already has one. "Paid to" holds them as 'paid_to:<key>'.
  const paidToChoices = editing?.direction === 'out' && !editing?.purchase_invoice_id && !payroll && !vendorPay
    && (party === 'vendor' || editing?.paid_to)
    ? [{ value: 'paid_to:misc', label: `${PAID_TO.misc} (not a vendor)` }, { value: 'paid_to:internal', label: PAID_TO.internal }]
    : [];
  const paidToValue = editing?.paid_to && paidToChoices.length ? `paid_to:${editing.paid_to}` : editing?.vendor_id || '';
  const setPaidTo = (v) => setEditing((e) => (String(v).startsWith('paid_to:')
    ? { ...e, vendor_id: '', paid_to: v.slice('paid_to:'.length) }
    : { ...e, vendor_id: v, ...(e.paid_to !== undefined ? { paid_to: null } : {}) }));
  // Money in from no client (0118), the same two, offered on the Client ledger.
  const fromChoices = editing?.direction === 'in' && !paidByVendor && (party === 'client' || editing?.paid_to)
    ? [{ value: 'paid_to:misc', label: `${PAID_TO.misc} (not a client)` }, { value: 'paid_to:internal', label: PAID_TO.internal }]
    : [];
  const fromValue = editing?.paid_to && fromChoices.length ? `paid_to:${editing.paid_to}` : editing?.client_id || '';
  const setFrom = (v) => setEditing((e) => (String(v).startsWith('paid_to:')
    ? { ...e, client_id: '', paid_to: v.slice('paid_to:'.length) }
    : { ...e, client_id: v, ...(e.paid_to !== undefined ? { paid_to: null } : {}) }));

  const setAdvance = (advance) => setEditing((e) => ({
    ...e,
    category: advance ? ADVANCE : 'vendor_bill_payment',
    // The description it was given by default follows the switch.
    description: advance
      ? e.description.replace(/^Payment to /, 'Advance to ')
      : e.description.replace(/^Advance to /, 'Payment to '),
  }));

  // What the entry is worth in rupees. The figure the database will store as
  // `amount` and every total will sum. Shown live so a foreign-currency entry is
  // never a surprise after saving.
  const baseAmount = editing
    ? Math.round((Number(editing.original_amount) || 0) * (Number(editing.fx_rate) || 1) * 100) / 100
    : 0;

  /**
   * Picking a rate fills the GST amount, inclusive of tax. The same arithmetic
   * app.cash_entry_tax() applies, so the form and the database never disagree
   * about what "18%" means on a gross figure.
   */
  const setRate = (rate) => setEditing((e) => {
    const gross = (Number(e.original_amount) || 0) * (Number(e.fx_rate) || 1);
    const tax = rate > 0 ? Math.round((gross - gross / (1 + rate / 100)) * 100) / 100 : 0;
    return { ...e, tax_rate: rate, tax_amount: tax ? String(tax) : '' };
  });

  const switchDirection = (direction) => {
    // Keep what still means the same thing; drop the party and category, which
    // do not exist on the other side of the ledger.
    setEditing((e) => ({
      ...fresh(direction),
      ...(e._picker ? { _picker: e._picker } : {}),
      description: e.description,
      original_amount: e.original_amount, currency: e.currency, fx_rate: e.fx_rate,
      tax_amount: e.tax_amount, tax_rate: e.tax_rate,
      date: e.date, payment_method: e.payment_method, reference: e.reference,
      country_code: e.country_code, place_of_supply: e.place_of_supply,
      is_inter_state: e.is_inter_state,
      receipt_path: e.receipt_path, receipt_number: e.receipt_number, notes: e.notes,
    }));
    setPaidByVendor(party === 'vendor');
    setFormError('');
  };

  // The bill this entry pays, and how much of it is still open to this entry
  // (an edit may move its own amount up to the balance plus what it paid).
  const payingBill = editing?.purchase_invoice_id ? bills.find((b) => b.id === editing.purchase_invoice_id) : null;
  const payableNow = payingBill
    ? billBalance(payingBill) + (editing.id ? Number(allExpenses.find((x) => x.id === editing.id)?.amount) || 0 : 0)
    : 0;

  // The client invoice this credit is the receipt of (Mark Paid): the client,
  // project and amount come from it, and saving also records the payment on
  // the invoice, which is what makes it paid. What is open to this entry is
  // the balance plus what it already paid.
  // A saved one is only while it still has its payment on the invoice; an older
  // receipt linked to an invoice some other way is edited as a plain credit.
  const linkedInvoice = editing?.direction === 'in' && editing?.document_id
    ? docs.find((d) => d.id === editing.document_id) || null : null;
  const invoicePayment = linkedInvoice ? linkedPaymentOf(linkedInvoice, editing.id) : null;
  const payingInvoice = linkedInvoice && (!editing.id || invoicePayment) ? linkedInvoice : null;
  const receivableNow = payingInvoice
    ? documentStore.outstandingOf(payingInvoice) + (Number(invoicePayment?.amount) || 0)
    : 0;
  const invoiceProjects = payingInvoice
    ? allocations.filter((a) => a.source_type === 'invoice' && a.source_id === payingInvoice.id) : [];

  // TDS the client withheld (0124): money in, in rupees, from anyone but a
  // vendor paying money back. Not inside the amount, which is the cash; the
  // two together are what was paid, and settle the invoice.
  const inTds = editing?.direction === 'in' && !paidByVendor && !isForeign(editing?.currency);
  const tdsIn = inTds ? Number(editing.tds_amount) || 0 : 0;
  const tdsRate = editing?.tds_rate == null || editing.tds_rate === '' ? null : Number(editing.tds_rate);
  // A rate works the TDS out: on an invoice from its value before GST (and
  // the cash becomes what is left of the balance, unless it was changed);
  // otherwise from the cash, which is what was left after it.
  const setTdsRate = (rate) => setEditing((e) => {
    const cash = Number(e.original_amount) || 0;
    const before = Number(e.tds_amount) || 0;
    if (payingInvoice) {
      const tds = tdsOnInvoice(payingInvoice, receivableNow, rate);
      const untouched = Math.abs(cash + before - receivableNow) < 0.01;
      return { ...e, tds_rate: rate, tds_amount: tds ? String(tds) : '0',
        ...(untouched ? { original_amount: String(Math.round((receivableNow - tds) * 100) / 100) } : {}) };
    }
    const tds = tdsOnCash(cash, rate);
    return { ...e, tds_rate: rate, tds_amount: tds ? String(tds) : '0' };
  });
  // The amount typed again: a TDS worked out at a rate follows it.
  const setAmount = (v) => setEditing((e) => {
    const rate = Number(e.tds_rate) || 0;
    if (!inTds || payingInvoice || !(rate > 0)) return { ...e, original_amount: v };
    const tds = tdsOnCash(v, rate);
    return { ...e, original_amount: v, tds_amount: tds ? String(tds) : '0' };
  });

  const handleSave = async (e) => {
    e.preventDefault();
    if (!editing.description.trim()) { setFormError('Say what this was for.'); return; }
    if (!(Number(editing.original_amount) > 0)) { setFormError('Enter an amount greater than zero.'); return; }
    if (editing.purchase_invoice_id && !payingBill) { setFormError('The bill this pays could not be found. Reload and try again.'); return; }
    if (payingBill && Number(editing.original_amount) > payableNow + 0.005) {
      setFormError(`At most the bill's balance, ${money(payableNow, 2)}.`);
      return;
    }
    if (!editing.id && editing.document_id && !linkedInvoice) { setFormError('The invoice this pays could not be found. Reload and try again.'); return; }
    if (payingInvoice && Number(editing.original_amount) + tdsIn > receivableNow + 0.005) {
      setFormError(tdsIn > 0
        ? `The amount and the TDS together are at most the invoice's balance, ${money(receivableNow, 2)}.`
        : `At most the invoice's balance, ${money(receivableNow, 2)}.`);
      return;
    }
    if (inTds && !(Number(editing.tds_amount || 0) >= 0)) {
      setFormError('Enter the TDS as zero or more.');
      return;
    }
    if (!(Number(editing.fx_rate) > 0)) { setFormError('Enter an exchange rate greater than zero.'); return; }
    if (!people && !vendorPayNoGst && Number(editing.tax_amount || 0) > baseAmount) {
      setFormError('The GST cannot be more than the amount it is part of.');
      return;
    }
    if (people && !(Number(editing.tds_amount || 0) >= 0)) {
      setFormError('Enter the TDS as zero or more.');
      return;
    }
    // The Vendor ledger keeps debits paid to a vendor or a person, so one with
    // neither would save and never show there.
    if (party === 'vendor' && editing.direction === 'out' && !payingBill && !editing.employee_id
      && (payroll || (!editing.vendor_id && !editing.paid_to))) {
      setFormError(payroll
        ? `Choose the ${payroll === 'intern' ? 'intern' : 'employee'} it was paid to.`
        : `Choose who it was paid to: a vendor, ${PAID_TO.misc} or ${PAID_TO.internal}.`);
      return;
    }
    setSaving(true);
    setFormError('');
    const section = SECTION[editing.direction];
    // `day`, `party` and `treatment` are display fields this page derives when
    // it merges the two tables into one ledger, not columns. orgStore's toRow
    // would drop them anyway; they are stripped here so the optimistic cache
    // write does not carry them either.
    const { direction: _d, day: _day, party: _party, treatment: _t, _picker: chosen, _share: _s, _full: _f, _parts: _p, _replacesBill: replacesBill, ...data } = editing;
    // A bill payment is paid, in rupees, and split the way the bill is.
    if (payingBill) Object.assign(data, { currency: baseCurrency(), fx_rate: 1, tax_amount: 0, tax_rate: 0, status: 'paid', billable: false });
    // A salary or stipend has a person, never a vendor.
    if (payroll) data.vendor_id = '';
    // Miscellaneous / Internal Purpose is no vendor's (money out) and no
    // client's (money in); a bill payment, a vendor payment, a salary or an
    // invoice's receipt is never one of them.
    if (data.paid_to) {
      const out = editing.direction === 'out';
      const taken = out ? payingBill || payroll || vendorPay || data.vendor_id
        : payingInvoice || paidByVendor || data.client_id || data.vendor_id;
      if (taken) data.paid_to = null;
      else if (out) data.vendor_id = '';
      else data.client_id = '';
    }
    // A receipt of an invoice is in rupees and from its client; the invoice
    // already counts the sale and its GST, so this is cash in only.
    if (payingInvoice) Object.assign(data, { currency: baseCurrency(), fx_rate: 1, tax_amount: 0, tax_rate: 0, client_id: payingInvoice.customer_id || data.client_id || '' });
    // People & labour has TDS and no GST; anything else has no TDS.
    // Money coming in has no GST either: the invoice charges it.
    if (people || receiptNoGst || vendorPayNoGst) Object.assign(data, { tax_amount: 0, tax_rate: 0, is_inter_state: false });
    if (!people && !inTds && 'tds_amount' in data) data.tds_amount = 0;
    if (!inTds && 'tds_rate' in data) data.tds_rate = null;
    const picker = payingBill ? billPicker(payingBill, Number(editing.original_amount))
      : payingInvoice ? invoicePickerOf(allocations, payingInvoice, Number(editing.original_amount)) : chosen;
    try {
      let id = editing.id;
      if (id) await orgStore.updateItem(section, id, data);
      else id = (await orgStore.addItem(section, data)).id;
      // The project split follows the entry in the same click. If it fails the
      // entry stays saved and the sheet stays open on it, so a retry edits
      // rather than duplicates.
      try {
        await saveSplitFromPicker(editing.direction === 'in' ? 'income_entry' : 'expense', id, picker);
      } catch (allocErr) {
        setEditing((x) => ({ ...x, id }));
        setFormError(`Entry saved, but the project split was not: ${allocErr.message}`);
        return;
      }
      // A bill whose Type was changed: this credit takes its place. Payments
      // to the vendor stay; any still linked to the bill are let go of first.
      if (replacesBill) {
        try {
          for (const x of allExpenses.filter((p) => p.purchase_invoice_id === replacesBill)) {
            await orgStore.updateItem('expenses', x.id, { purchase_invoice_id: null, unlink_bill: true });
          }
          await orgStore.removeItem('purchase_invoices', replacesBill);
        } catch (billErr) {
          orgStore.refreshSection('purchase_invoices');
          setEditing((x) => ({ ...x, id, _replacesBill: undefined }));
          setFormError(`Credit saved, but the old bill could not be removed: ${billErr.message}. Delete it from the ledger.`);
          return;
        }
        toast(`Bill moved to ${titleCase(categoryOf(editing.category)?.group_label || 'the new Type')}`, 'success');
        onClose();
        return;
      }
      if (payingBill) orgStore.refreshSection('purchase_invoices');
      if (payingInvoice) {
        try {
          await orgStore.syncReceiptPayment(id, payingInvoice.id, {
            // The cash and the TDS withheld: together what the client paid of it.
            amount: Math.round((Number(editing.original_amount) + tdsIn) * 100) / 100, paidOn: editing.date,
            method: methodLabel(editing.payment_method), reference: editing.reference || editing.receipt_number || '',
          });
        } catch (payErr) {
          setEditing((x) => ({ ...x, id }));
          setFormError(`Credit saved, but the invoice was not marked paid: ${payErr.message}. Save again to retry.`);
          return;
        }
        toast(`${docNumber(payingInvoice)} ${Number(editing.original_amount) + tdsIn >= receivableNow - 0.005 ? 'marked paid' : 'part paid'}. Credit recorded`, 'success');
        onClose();
        return;
      }
      toast(payingBill
        ? (editing.id ? 'Bill payment updated' : `Payment recorded against bill ${payingBill.bill_number}`)
        : (editing.id ? 'Entry updated' : 'Entry recorded'), 'success');
      onClose();
    } catch (err) {
      // An edit that would leave the entry worth less than its project split
      // is refused by the database (ALLOCATION_EXCEEDS_SOURCE).
      // Before 0117 the database has no paid_to column to save the choice in.
      setFormError(/expenses_one_salary_per_month_idx/.test(String(err?.message || ''))
        ? `This person is already paid for ${monthName(String(editing.pay_period || editing.date || '').slice(0, 7))}. Pick another month, or edit that payment.`
        : /tds_(amount|rate)/.test(String(err?.message || '')) && editing.direction === 'in'
        ? 'TDS on money coming in needs database update 0124 (income TDS). Run it in Supabase, then save again.'
        : /paid_to/.test(String(err?.message || ''))
        ? `${PAID_TO.misc} and ${PAID_TO.internal} need database update ${editing.direction === 'in' ? '0118 (income paid_to)' : '0117 (expense paid_to)'}. Run it in Supabase, then save again.`
        : friendlyError(err).message || 'Could not save this entry.');
    } finally {
      setSaving(false);
    }
  };

  const picked = editing ? categoryOf(editing.category) : null;
  const pickedTreatment = editing
    ? TREATMENTS[picked?.treatment || (editing.direction === 'in' ? 'revenue' : 'operating')]
    : null;

  // "Type" is the category's group and "Sub-Type" the category inside it;
  // only the category is stored. Picking a Type moves to its first category,
  // or, for a new Company Ledger entry, to the bill or Vendor Payment form.
  const typeGroups = editing ? groupedCategories(editing.direction) : [];
  const types = editing ? ledgerTypes(editing.direction) : [];
  const vendorTypeLabel = types.find((x) => x.kind === 'vendor')?.label || '';
  const typeLabel = vendorPay ? vendorTypeLabel : picked?.group_label || typeGroups[0]?.label || '';
  const typeGroup = typeGroups.find((g) => g.label === typeLabel) || null;
  const setType = (label) => {
    const kind = types.find((x) => x.label === label)?.kind;
    if (onType && !editing.id && kind !== 'entry') { onType(label); return; }
    // A saved debit moved to Vendor Payment pays what the vendor is owed;
    // switched there the Against Pending | Advance choice takes over.
    if (kind === 'vendor') { setEditing((e) => ({ ...e, category: 'vendor_bill_payment', tax_amount: 0, tax_rate: 0, is_inter_state: false })); return; }
    const first = typeGroups.find((g) => g.label === label)?.items[0];
    if (first) set('category', first.key);
  };

  // A new Company Ledger Credit or Debit starts with its Type, as the bill
  // and Vendor Payment forms it can hand over to do.
  const typeFirst = !!onType && !editing.id && !payingBill;
  const typeRows = (
    <>
      <div className="prod-field">
        <label htmlFor="cb-type">Type</label>
        <select id="cb-type" value={typeLabel} onChange={(e) => setType(e.target.value)}>
          {types.map((x) => <option key={x.label} value={x.label}>{titleCase(x.name)}</option>)}
          {/* The row's own group, when none of its categories is offered any more. */}
          {typeLabel && !typeGroup && <option value={typeLabel}>{typeLabel}</option>}
        </select>
      </div>
      {!vendorPay && (
      <div className="prod-field">
        <label htmlFor="cb-cat">Sub-Type</label>
        <select id="cb-cat" value={editing.category}
          onChange={(e) => set('category', e.target.value)}>
          {(typeGroup?.items || []).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          {/* The row's own category, when it is one no longer offered. */}
          {editing.category && !picked?.active && (
            <option value={editing.category}>{categoryLabel(editing.category)}</option>
          )}
        </select>
        {/* aria-live because the text changes under a control the user is operating. */}
        <p className="prod-field-note" aria-live="polite" title={pickedTreatment?.note}>
          {picked?.hint || pickedTreatment?.label}
        </p>
      </div>
      )}
    </>
  );

  return (
    <Modal
      title={editing.id
        ? `Edit ${editing.direction === 'in' ? 'credit' : editing.purchase_invoice_id ? 'bill payment' : 'debit'}`
        : editing.purchase_invoice_id ? 'Record a bill payment'
          : payingInvoice ? `Mark ${docNumber(payingInvoice)} Paid`
          : onType && party === 'vendor' ? (editing.direction === 'in' ? 'Vendor Bills' : 'Money Going Out')
          : onType ? `Record a ${editing.direction === 'in' ? 'Credit' : 'Debit'}`
            : party === 'client' ? 'Money Coming In' : 'Record money'}
      onClose={onClose}
      dirty={dirty}
    >
      <form onSubmit={handleSave} className="prod-modal-body cb-form">
        {formError && <div className="prod-form-error" role="alert">{formError}</div>}

        {/* Direction is only switchable while creating: moving a saved row
            between two tables would orphan its id, its receipt and its
            audit trail. */}
        {payingBill && (
          <p className="prod-perf-note">
            Paying bill <strong>{payingBill.bill_number}</strong>
            {nameOf(vendors, payingBill.vendor_id, 'company_name') ? ` from ${nameOf(vendors, payingBill.vendor_id, 'company_name')}` : ''}
            {' '}· total {money(payingBill.total, 2)} · already paid {money(payingBill.amount_paid, 2)} · balance {money(billBalance(payingBill), 2)}.
            {' '}The bill already counts the cost and its GST, so this entry is cash out only.
          </p>
        )}

        {payingInvoice && (
          <p className="prod-perf-note">
            Receipt for invoice <strong>{docNumber(payingInvoice)}</strong>
            {payingInvoice.clientName || payingInvoice.issued_to ? ` from ${payingInvoice.clientName || payingInvoice.issued_to}` : ''}
            {' '}· total {money(payingInvoice.grand_total, 2)} · already paid {money(Math.max(0, Number(payingInvoice.amount_paid || 0) - (Number(invoicePayment?.amount) || 0)), 2)} · balance {money(receivableNow, 2)}.
            {' '}Saving credits it and marks the invoice paid.
          </p>
        )}

        {/* With `onType` the side was chosen on Record Money; a client's
            Record Receipt is always money in. */}
        {!editing.id && !payingBill && !payingInvoice && !onType && party !== 'client' && (
          <div className="cb-direction" role="group" aria-label="Direction">
            <button type="button" aria-pressed={editing.direction === 'in'}
              className={editing.direction === 'in' ? 'active' : ''}
              onClick={() => switchDirection('in')}>
              <ArrowDownLeft size={16} aria-hidden="true" /> Credit
            </button>
            <button type="button" aria-pressed={editing.direction === 'out'}
              className={editing.direction === 'out' ? 'active' : ''}
              onClick={() => switchDirection('out')}>
              <ArrowUpRight size={16} aria-hidden="true" /> Debit
            </button>
          </div>
        )}

        {/*: the essentials: how much, when, what for, who, where it belongs, then the proof, */}
        <div className="prod-form-grid">
          <h3 className="form-section">What and How Much</h3>
          {typeFirst && typeRows}

          <div className="prod-field">
            <label className="req" htmlFor="cb-amount">Amount</label>
            <div className="cb-amount">
              <span aria-hidden="true">{sym(editing.currency)}</span>
              <input id="cb-amount" type="number" min="0.01" step="0.01" required autoFocus
                inputMode="decimal" placeholder="0" max={payingBill ? payableNow : payingInvoice ? receivableNow : undefined}
                value={editing.original_amount}
                onChange={(e) => setAmount(e.target.value)} />
            </div>
            {isForeign(editing.currency) && (
              <p className="prod-field-note">Recorded as {money(baseAmount, 2)} at the rate under More Details.</p>
            )}
            {(payingBill || payingInvoice) && (
              <p className="prod-field-note">The {payingBill ? 'bill' : 'invoice'}'s balance. Lower it for a part payment.</p>
            )}
          </div>

          <div className="prod-field">
            <label htmlFor="cb-date">{editing.direction === 'in' ? 'Received on' : 'Paid on'}</label>
            <input id="cb-date" type="date" value={editing.date || ''}
              onChange={(e) => set('date', e.target.value)} />
          </div>

          <div className="prod-field full">
            <label className="req" htmlFor="cb-desc">What was it for?</label>
            <input id="cb-desc" value={editing.description} required
              placeholder={editing.direction === 'in' ? 'e.g. Counter sale of 3 units' : 'e.g. September salaries'}
              onChange={(e) => set('description', e.target.value)} />
          </div>

          <h3 className="form-section">Who and Where</h3>
          {/* Who, then what kind: the party first, and the kind in two steps,
              the group (Type) and the category inside it (Sub-Type). */}
          {editing.direction === 'in' ? (
            <div className="prod-field full">
              <label htmlFor={paidByVendor ? 'cb-from-vendor' : 'cb-client'}>{party === 'vendor' ? 'Vendor' : party === 'client' ? 'Client' : 'Who paid you'}</label>
              {/* A client, or a vendor paying money back (0098): one or the other.
                  A Client or Vendor page already says which. */}
              {!party && (
              <div className="cb-direction" role="group" aria-label="Who paid you" style={{ marginBottom: 8 }}>
                <button type="button" aria-pressed={!paidByVendor} className={!paidByVendor ? 'active' : ''}
                  onClick={() => payFrom(false)}>
                  Client
                </button>
                <button type="button" aria-pressed={paidByVendor} className={paidByVendor ? 'active' : ''}
                  onClick={() => payFrom(true)}>
                  Vendor
                </button>
              </div>
              )}
              {paidByVendor ? (
                <VendorSelect id="cb-from-vendor" value={editing.vendor_id || ''} noneLabel="Not recorded"
                  vendors={vendors.filter((v) => !v.archived_at || v.id === editing.vendor_id)}
                  onChange={(v) => set('vendor_id', v)} projectId={projectId} />
              ) : (
                <ClientSelect id="cb-client" value={fromValue} disabled={!!payingInvoice} noneLabel="Not recorded"
                  extra={payingInvoice ? [] : fromChoices}
                  clients={clients} onChange={setFrom} projectId={projectId} />
              )}
              {!paidByVendor && !payingInvoice && fromChoices.length > 0 && editing.paid_to && (
                <p className="prod-field-note">
                  {editing.paid_to === 'internal' ? 'Money in for the company\'s own purpose.' : 'Money in from no client.'}
                  {' '}Listed under Other Money Inward, not counted against what clients owe.
                </p>
              )}
            </div>
          ) : payroll ? (
            <div className="prod-field full">
              <label htmlFor="cb-payee">Paid to</label>
              <select id="cb-payee" value={editing.employee_id || ''}
                onChange={(e) => set('employee_id', e.target.value)}>
                <option value="">{payroll === 'intern' ? 'Not an intern' : 'Not an employee'}</option>
                {payees.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {payees.length === 0 && (
                <p className="prod-field-note">
                  {payroll === 'intern' ? 'No current interns in Team.' : 'No current employees in Team.'}
                </p>
              )}
              <label htmlFor="cb-pay-month" style={{ marginTop: 12 }}>{payroll === 'intern' ? 'Stipend for' : 'Salary for'}</label>
              <input id="cb-pay-month" type="month"
                value={String(editing.pay_period || editing.date || '').slice(0, 7)}
                onChange={(e) => setPayMonth(e.target.value)} />
              <p className="prod-field-note">The month this pays for. One {payroll === 'intern' ? 'stipend' : 'salary'} a month per person.</p>
            </div>
          ) : (
            <div className="prod-field full">
              <label htmlFor="cb-vendor">Paid to</label>
              <VendorSelect id="cb-vendor" value={paidToValue} disabled={!!payingBill}
                noneLabel={party === 'vendor' && paidToChoices.length ? null : 'Not a vendor'} extra={paidToChoices}
                vendors={vendors.filter((v) => !v.archived_at || v.id === editing.vendor_id)}
                onChange={setPaidTo} projectId={projectId} />
              {editing.paid_to === 'internal' && paidToChoices.length > 0 && (
                <p className="prod-field-note">The company's own spend, e.g. travel and costs at an event. Listed here, not counted against what vendors are owed.</p>
              )}
              {editing.paid_to === 'misc' && paidToChoices.length > 0 && (
                <p className="prod-field-note">Paid to no vendor. Listed here, not counted against what vendors are owed.</p>
              )}
            </div>
          )}

          {vendorPay && (
          <div className="prod-field full">
            <div className="cb-direction" role="group" aria-label="What this pays" style={{ marginBottom: 0 }}>
              <button type="button" aria-pressed={!isAdvance} className={!isAdvance ? 'active' : ''}
                onClick={() => setAdvance(false)}>
                Against Pending
              </button>
              <button type="button" aria-pressed={isAdvance} className={isAdvance ? 'active' : ''}
                onClick={() => setAdvance(true)}>
                Advance
              </button>
            </div>
            <p className="prod-field-note">
              {isAdvance
                ? 'Paid before the bill. Recorded as one debit to the vendor.'
                : 'Paid towards what the vendor is owed. Recorded as one debit to the vendor, not split over bills.'}
            </p>
          </div>
          )}

          {payingBill ? (
          // The bill's own category, read-only: the entry is still stored as a
          // bill payment, so the cost and GST the bill counts are not counted again.
          <div className="prod-field full">
            <label htmlFor="cb-cat">Type</label>
            <input id="cb-cat" readOnly
              value={`${[payingBill.category, payingBill.description].filter(Boolean).join(' · ') || 'Purchase'} (bill payment)`} />
            <p className="prod-field-note">From the bill. It already counts the cost and its GST, so this is cash only.</p>
          </div>
          ) : payingInvoice ? (
          <div className="prod-field full">
            <label htmlFor="cb-cat">Type</label>
            <input id="cb-cat" readOnly value={`Invoice receipt (${docNumber(payingInvoice)})`} />
            <p className="prod-field-note">From the invoice. It already counts the sale and its GST, so this is cash only.</p>
          </div>
          ) : typeFirst || (vendorPay && !editing.id) ? null : typeRows}

          {/* Project-specific or General: asked up front, because it is how
              the ledger is read, per project, and everything else. On a
              project's page it is that project's, and not asked. */}
          {projectId ? null : payingInvoice ? (
            <div className="prod-field full">
              <label>Project or General</label>
              <p className="prod-field-note">
                {invoiceProjects.length === 0
                  ? 'Others, as the invoice is.'
                  : `${invoiceProjects.map((a) => projectName(a.project_id)).join(', ')}, from the invoice.`}
              </p>
            </div>
          ) : payingBill ? (
            <div className="prod-field full">
              <label>Project or General</label>
              <p className="prod-field-note">
                {billAllocations(payingBill.id).length === 0
                  ? 'Others, as the bill is.'
                  : `${billAllocations(payingBill.id).map((a) => projectName(a.project_id)).join(', ')}, from the bill.`}
              </p>
            </div>
          ) : (
          <ProjectPicker
            label="Project or General"
            noneLabel="Others (not for a project)"
            note={editing.direction === 'in' ? 'General: a loan, credits, interest…' : 'General: office expenses, petrol, rent…'}
            value={editing._picker || pickerFromAllocations(
              editing.direction === 'in' ? 'income_entry' : 'expense', editing.id)}
            onChange={(p) => set('_picker', p)}
            net={people ? baseAmount : Math.max(0, baseAmount - (Number(editing.tax_amount) || 0))}
            clientId={editing.client_id || null}
          />
          )}

          <h3 className="form-section">Proof and Payment</h3>
          <div className="prod-field">
            <label>Receipt or proof</label>
            <ReceiptField path={editing.receipt_path}
              kind={editing.direction === 'in' ? 'income' : 'expenses'}
              onChange={(p) => set('receipt_path', p)} />
          </div>

          <div className="prod-field">
            <label htmlFor="cb-receipt-no">Receipt Number</label>
            <input id="cb-receipt-no" value={editing.receipt_number || ''} placeholder="As printed on the receipt"
              onChange={(e) => set('receipt_number', e.target.value)} />
          </div>

          <fieldset className="prod-field full cb-fieldset">
            <legend>Mode of Payment</legend>
            <div className="cb-chips">
              {methods.map((m) => (
                <button key={m.key} type="button" aria-pressed={editing.payment_method === m.key}
                  className={editing.payment_method === m.key ? 'active' : ''}
                  onClick={() => set('payment_method', m.key)}>{m.label}</button>
              ))}
            </div>
          </fieldset>

          {inTds && (
          <fieldset className="prod-field full cb-fieldset">
            <legend>TDS deducted by client</legend>
            <div className="cb-chips">
              {TDS_RATES.map((r) => {
                const on = r === 0 ? !(tdsIn > 0) && (tdsRate == null || tdsRate === 0) : tdsRate === r;
                return (
                  <button key={r} type="button" aria-pressed={on} className={on ? 'active' : ''}
                    onClick={() => setTdsRate(r)}>{r === 0 ? 'No TDS' : `${r}%`}</button>
                );
              })}
            </div>
            <div className="cb-amount" style={{ marginTop: 8 }}>
              <span aria-hidden="true">{sym(editing.currency)}</span>
              <input id="cb-tds-in" type="number" min="0" step="0.01" inputMode="decimal" placeholder="TDS amount"
                aria-label="TDS amount" value={tdsIn > 0 ? editing.tds_amount : ''}
                onChange={(e) => setEditing((x) => ({ ...x, tds_amount: e.target.value, tds_rate: null }))} />
            </div>
            <p className="prod-field-note">
              {tdsIn > 0
                ? `Received ${money(Number(editing.original_amount) || 0, 2)} + TDS ${money(tdsIn, 2)}${tdsRate ? ` (${tdsRate}%)` : ''} = ${money((Number(editing.original_amount) || 0) + tdsIn, 2)} settled. Claim the TDS against Form 26AS.`
                : payingInvoice
                  ? 'Pick the rate the client deducted, worked out on the invoice before GST, or type the amount from their TDS certificate.'
                  : 'Pick the rate the client deducted, or type the amount from their TDS certificate. The amount above is the cash received.'}
            </p>
          </fieldset>
          )}

          {payingInvoice ? (
            <div className="prod-field full">
              <label>GST</label>
              <p className="prod-field-note">
                None on this entry. The invoice's output GST of {money(payingInvoice.gst_amount, 2)} is already in the Tax Summary.
              </p>
            </div>
          ) : payingBill ? (
            <div className="prod-field full">
              <label>GST</label>
              <p className="prod-field-note">
                None on this entry. The bill's input GST of {money(payingBill.tax_amount, 2)} is already in the Tax Summary.
              </p>
            </div>
          ) : people ? (
            <div className="prod-field full">
              <label htmlFor="cb-tds">TDS</label>
              <div className="cb-amount">
                <span aria-hidden="true">{sym(editing.currency)}</span>
                <input id="cb-tds" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0"
                  value={editing.tds_amount || ''} onChange={(e) => set('tds_amount', e.target.value)} />
              </div>
              <p className="prod-field-note">
                Tax withheld from the pay, on top of the amount paid out. Record it under Financing & Tax → TDS deposited when it is paid to the government.
              </p>
            </div>
          ) : receiptNoGst || vendorPayNoGst ? null : (
          <fieldset className="prod-field full cb-fieldset">
            <legend>GST {editing.direction === 'in' ? 'collected' : 'paid'}</legend>
            <div className="cb-chips">
              {GST_RATES.map((r) => (
                <button key={r} type="button" aria-pressed={Number(editing.tax_rate) === r}
                  className={Number(editing.tax_rate) === r ? 'active' : ''}
                  onClick={() => setRate(r)}>{r === 0 ? 'No GST' : `${Number(r).toFixed(2)}%`}</button>
              ))}
            </div>
            {Number(editing.tax_amount) > 0 && (
              <p className="prod-field-note">{money(Number(editing.tax_amount), 2)} of the amount is GST.</p>
            )}
          </fieldset>
          )}

          <div className="prod-field full">
            <label htmlFor="cb-notes">Notes</label>
            <textarea id="cb-notes" rows={2} value={editing.notes || ''}
              onChange={(e) => set('notes', e.target.value)} />
          </div>
        </div>

        {/*: everything else, folded away until asked for; held open while a
            foreign currency needs its rate, a required field inside. */}
        <details className="cb-more" open={moreOpen || isForeign(editing.currency)}
          onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
          <summary className="cb-more-title">More Details</summary>
          <div className="prod-form-grid">
            <div className="prod-field">
              <label htmlFor="cb-currency">Currency</label>
              <select id="cb-currency" value={editing.currency} disabled={!!payingBill || !!payingInvoice}
                onChange={(e) => set('currency', e.target.value)}>
                {[...new Set([editing.currency, ...currencies()].filter(Boolean))].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {isForeign(editing.currency) ? (
              <div className="prod-field">
                <label className="req" htmlFor="cb-fx">Rate for 1 {editing.currency} in {currencySymbol()}</label>
                <input id="cb-fx" type="number" min="0.000001" step="0.000001" required
                  value={editing.fx_rate} onChange={(e) => set('fx_rate', e.target.value)} />
                <p className="prod-field-note">The rate on the day the money moved.</p>
              </div>
            ) : <div className="prod-field" aria-hidden="true" />}

            {!payingBill && !payingInvoice && !people && !receiptNoGst && !vendorPayNoGst && (
            <div className="prod-field">
              <label htmlFor="cb-tax">GST amount ({sym(editing.currency)})</label>
              <input id="cb-tax" type="number" min="0" step="0.01" value={editing.tax_amount}
                onChange={(e) => set('tax_amount', e.target.value)} />
              <p className="prod-field-note">Filled from the rate. Change it if the bill rounds differently.</p>
            </div>
            )}

            <div className="prod-field">
              <label htmlFor="cb-ref">Reference</label>
              <input id="cb-ref" value={editing.reference || ''} placeholder="UTR, cheque no., payout id"
                onChange={(e) => set('reference', e.target.value)} />
            </div>

            {editing.direction === 'in' ? (
              <div className="prod-field">
                <label htmlFor="cb-catalog">What was sold</label>
                <select id="cb-catalog" value={editing.catalog_item_id || ''}
                  onChange={(e) => set('catalog_item_id', e.target.value)}>
                  <option value="">Not a catalogue product</option>
                  {catalog.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            ) : (
              <>
                {!payingBill && !payroll && (
                <div className="prod-field">
                  <label htmlFor="cb-employee">Paid to a person</label>
                  <select id="cb-employee" value={editing.employee_id || ''}
                    onChange={(e) => set('employee_id', e.target.value)}>
                    <option value="">Not a person</option>
                    {employees.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                )}
                {/* Product Planner is retired: its products are only offered
                    where some already exist, so old expenses keep their link. */}
                {!payingBill && (products.length > 0 || editing.product_id) && (
                <div className="prod-field">
                  <label htmlFor="cb-product">Spent on (product)</label>
                  <select id="cb-product" value={editing.product_id || ''}
                    onChange={(e) => set('product_id', e.target.value)}>
                    <option value="">Not product-specific</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                )}
                <div className="prod-field">
                  <label htmlFor="cb-department">Department</label>
                  <select id="cb-department" value={editing.department_id || ''}
                    onChange={(e) => set('department_id', e.target.value)}>
                    <option value="">Not attributed</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div className="prod-field">
                  <label htmlFor="cb-out-client">For a client</label>
                  <ClientSelect id="cb-out-client" value={editing.client_id || ''} disabled={!!payingBill} noneLabel="Not client-specific"
                    clients={clients} onChange={(id) => set('client_id', id)} projectId={projectId} />
                  {!payingBill && (
                  <label className="cb-check">
                    <input type="checkbox" checked={!!editing.billable}
                      disabled={!editing.client_id}
                      onChange={(e) => set('billable', e.target.checked)} />
                    Re-bill it to them
                  </label>
                  )}
                </div>
                {!payingBill && (
                <div className="prod-field">
                  <label htmlFor="cb-status">Has it been paid?</label>
                  <select id="cb-status" value={editing.status}
                    onChange={(e) => set('status', e.target.value)}>
                    <option value="paid">Yes, paid</option>
                    <option value="pending">Not yet, committed</option>
                  </select>
                </div>
                )}
              </>
            )}

            <div className="prod-field">
              <label htmlFor="cb-country">Country</label>
              <CountrySelect id="cb-country" value={editing.country_code}
                ariaLabel="Country the money came from or went to"
                placeholder="Worked out automatically"
                onChange={(code) => set('country_code', code || '')} />
            </div>

            <div className="prod-field">
              <label htmlFor="cb-pos">Place of supply</label>
              <PlaceOfSupplyInput id="cb-pos" country={editing.country_code}
                value={editing.place_of_supply} onChange={(v) => set('place_of_supply', v)} />
              {!people && !receiptNoGst && !vendorPayNoGst && (
              <label className="cb-check">
                <input type="checkbox" checked={!!editing.is_inter_state}
                  onChange={(e) => set('is_inter_state', e.target.checked)} />
                Inter-state (IGST)
              </label>
              )}
            </div>

          </div>
        </details>

        <div className="prod-modal-foot">
          <button type="button" className="prod-btn-ghost" onClick={leave}>Cancel</button>
          <button type="submit" className="prod-btn-primary" disabled={saving}>
            {saving ? 'Saving...' : editing.id ? 'Save changes' : payingBill ? 'Record payment' : editing.document_id ? 'Save' : 'Record entry'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

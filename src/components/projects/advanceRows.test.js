import { describe, it, expect } from 'vitest';
import { advanceRows } from './advanceRows.js';

// Client ledger rows, oldest first: an invoice is a debit, a receipt a credit (sign -1).
const inv = (id, client, value) => ({ id, s: { client_id: client }, value, credit: false });
const rec = (id, client, value) => ({ id, s: { client_id: client }, value, credit: true });
const ids = (set) => [...set].map((r) => r.id).sort();

describe('advanceRows', () => {
  it('keeps only the invoices a client overpaid and their receipts', () => {
    const list = [
      inv('i1', 'clientA', 350000), rec('r1', 'clientA', 350000),
      inv('i2', 'clientB', 150000), rec('r2', 'clientB', 150000),
      inv('i3', 'clientA', 165200), rec('r3', 'clientA', 165454.55),
      inv('i4', 'clientB', 165200), rec('r4', 'clientB', 165454.55),
      inv('i5', 'clientC', 55000), rec('r5', 'clientC', 55000),
    ];
    expect(ids(advanceRows(list, -1))).toEqual(['i3', 'i4', 'r3', 'r4']);
  });

  it('brings in the other receipts on an overpaid invoice, so the balance ends at the advance', () => {
    const list = [inv('i1', 'a', 100), rec('r1', 'a', 60), rec('r2', 'a', 50)];
    const kept = advanceRows(list, -1);
    expect(ids(kept)).toEqual(['i1', 'r1', 'r2']);
    const balance = [...kept].reduce((n, r) => n + (r.credit ? r.value : -r.value) * -1, 0);
    expect(balance).toBeCloseTo(-10);
  });

  it('drops an advance a later invoice used up', () => {
    const list = [inv('i1', 'a', 100), rec('r1', 'a', 110), inv('i2', 'a', 10)];
    expect(advanceRows(list, -1).size).toBe(0);
  });

  it('keeps a receipt with no invoice at all, and leaves out money from no client', () => {
    const list = [rec('r1', 'a', 500), { id: 'm1', s: {}, value: 900, credit: true, settles: true }];
    expect(ids(advanceRows(list, -1))).toEqual(['r1']);
  });

  it('works the other way on the vendor ledger (a bill is the credit)', () => {
    const bill = (id, v, value) => ({ id, s: { vendor_id: v }, value, credit: true });
    const pay = (id, v, value) => ({ id, s: { vendor_id: v }, value, credit: false });
    expect(ids(advanceRows([bill('b1', 'v', 100), pay('p1', 'v', 100), pay('p2', 'v', 40)], 1))).toEqual(['p2']);
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb } from './agent/testing/fakeDb.js';

/*
 * /api/portal POST (kept under api/_lib: Vercel would deploy a file directly in
 * api/ as a function). Token verification and storage are stubbed; the tables
 * are the in-memory fakeDb. What is pinned here: an action only applies to the
 * document types it belongs to; inherited object keys are not actions; and the
 * notification prints amounts in the document's own org's currency, never one
 * left behind by another request.
 */

let db;
const grants = {};

vi.mock('./portalToken.js', async () => {
  const { HttpError } = await import('./auth.js');
  return {
    verifyToken: async (token) => {
      if (!grants[token]) throw new HttpError(401, 'Invalid portal token');
      return grants[token];
    },
  };
});
vi.mock('./supabaseAdmin.js', () => ({ supabaseAdmin: () => db }));

const { default: handler } = await import('../portal.js');

function post(body) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.statusCode = c; return this; },
      json(b) { resolve({ status: this.statusCode, body: b }); return this; },
    };
    handler({ method: 'POST', url: '/api/portal', headers: { 'user-agent': 'test' }, body }, res);
  });
}

const SIG = 'data:image/png;base64,iVBORw0KGgo=';

beforeEach(() => {
  db = fakeDb({
    organizations: [
      { id: 'org-in', company_name: 'India Co', currency: 'INR', deleted_at: null },
      { id: 'org-us', company_name: 'US Co', currency: 'USD', deleted_at: null },
    ],
    records: [
      { id: 'rec-offer', org_id: 'org-in', type: 'offer', status: 'sent', recipient_name: 'Asha', recipient_email: 'asha@x.co', data: {} },
    ],
    financial_documents: [
      { id: 'inv-in', org_id: 'org-in', type: 'invoice', status: 'sent', doc_number: 'INV-1', payload: {} },
      { id: 'inv-us', org_id: 'org-us', type: 'invoice', status: 'sent', doc_number: 'INV-9', payload: {} },
    ],
    employees: [], notifications: [], payments: [], document_signatures: [], departments: [],
  });
  db.storage = { from: () => ({ upload: async () => ({ error: null }), createSignedUrl: async () => ({ data: { signedUrl: '' } }) }) };
  Object.assign(grants, {
    'tok-offer': { org_id: 'org-in', record_id: 'rec-offer', financial_doc_id: null, scope: 'sign' },
    'tok-inv-in': { org_id: 'org-in', record_id: null, financial_doc_id: 'inv-in', scope: 'sign' },
    'tok-inv-us': { org_id: 'org-us', record_id: null, financial_doc_id: 'inv-us', scope: 'sign' },
  });
});

const statusOf = (table, id) => db.tables[table].find((r) => r.id === id).status;

describe('/api/portal actions are tied to document types', () => {
  it('accepts an offer on an offer letter, as before', async () => {
    const r = await post({ token: 'tok-offer', action: 'accept_offer', payload: { name: 'Asha', signature: SIG } });
    expect(r.status).toBe(200);
    expect(statusOf('records', 'rec-offer')).toBe('signed');
  });

  it('refuses accept_offer on an invoice and leaves the invoice payable', async () => {
    const r = await post({ token: 'tok-inv-in', action: 'accept_offer', payload: { name: 'X', signature: SIG } });
    expect(r.status).toBe(400);
    expect(statusOf('financial_documents', 'inv-in')).toBe('sent');
  });

  it('refuses acknowledge and mou_sign on documents they do not belong to', async () => {
    expect((await post({ token: 'tok-inv-in', action: 'acknowledge', payload: { signature: SIG } })).status).toBe(400);
    expect((await post({ token: 'tok-offer', action: 'mou_sign', payload: { signature: SIG } })).status).toBe(400);
    expect(statusOf('records', 'rec-offer')).toBe('sent');
  });

  it('does not treat inherited object keys as actions', async () => {
    for (const action of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      const r = await post({ token: 'tok-inv-in', action, payload: {} });
      expect(r.status).toBe(400);
    }
    expect(statusOf('financial_documents', 'inv-in')).toBe('sent');
    expect(db.tables.notifications).toHaveLength(0);
  });
});

describe('/api/portal notifications use the document org\'s currency', () => {
  const pay = (amountPaid) => ({ payment: { amountPaid, transactionId: 'UTR1', paymentMethod: 'UPI' } });

  it('prints a USD org\'s payment in dollars and an INR org\'s in rupees, even interleaved', async () => {
    const [us, ind] = await Promise.all([
      post({ token: 'tok-inv-us', action: 'payment_confirmation', payload: pay(100) }),
      post({ token: 'tok-inv-in', action: 'payment_confirmation', payload: pay(500) }),
    ]);
    expect(us.status).toBe(200);
    expect(ind.status).toBe(200);
    const msg = (docId) => db.tables.notifications.find((n) => n.financial_doc_id === docId).message;
    expect(msg('inv-us')).toMatch(/^\$100\.00/);
    expect(msg('inv-in')).toMatch(/^₹500\.00/);
  });
});

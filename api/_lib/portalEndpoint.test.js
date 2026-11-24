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

describe('/api/portal role-change salary needs an owner or admin to have written the notice', () => {
  const OWNER = 'u-owner';
  const ADMIN = 'u-admin';
  const MEMBER = 'u-member';

  function seedNotice(auditActors) {
    db.tables.employees.push({ id: 'emp-1', org_id: 'org-in', full_name: 'Ravi', role: 'Analyst' });
    db.tables.records.push({
      id: 'rec-rc', org_id: 'org-in', type: 'role_change', status: 'sent', recipient_name: 'Ravi',
      doc_number: 'RC-7', employee_id: 'emp-1', data: { new_role: 'Lead', new_salary: 90000 },
    });
    db.tables.memberships = [
      { org_id: 'org-in', user_id: OWNER, role: 'owner' },
      { org_id: 'org-in', user_id: ADMIN, role: 'admin' },
      { org_id: 'org-in', user_id: MEMBER, role: 'member' },
    ];
    db.tables.audit_log = auditActors.map(([action, actor]) => ({
      org_id: 'org-in', entity_type: 'records', entity_id: 'rec-rc', action, actor_id: actor,
    }));
    db.tables.employee_compensation = [];
    grants['tok-rc'] = { org_id: 'org-in', record_id: 'rec-rc', financial_doc_id: null, scope: 'sign' };
  }
  const acknowledge = () => post({ token: 'tok-rc', action: 'acknowledge', payload: { name: 'Ravi', signature: SIG } });
  const pending = () => db.tables.notifications.filter((n) => /needs an owner or admin/.test(n.title));

  it('applies the salary when an admin issued the notice (server writes with no actor do not count)', async () => {
    seedNotice([['records.insert', ADMIN], ['records.update', null]]);
    expect((await acknowledge()).status).toBe(200);
    expect(db.tables.employee_compensation).toEqual([expect.objectContaining({ employee_id: 'emp-1', amount: 90000 })]);
    expect(db.tables.employees[0].role).toBe('Lead');
    expect(pending()).toHaveLength(0);
  });

  it('leaves pay alone when a member issued it, applies the role, and tells only owners and admins', async () => {
    seedNotice([['records.insert', MEMBER]]);
    expect((await acknowledge()).status).toBe(200);
    expect(statusOf('records', 'rec-rc')).toBe('acknowledged');
    expect(db.tables.employee_compensation).toHaveLength(0);
    expect(db.tables.employees[0].role).toBe('Lead');
    expect(pending().map((n) => n.user_id).sort()).toEqual([ADMIN, OWNER]);
    expect(pending()[0].message).toMatch(/₹90,000\.00/);
  });

  it('leaves pay alone when a member edited an admin\'s notice', async () => {
    seedNotice([['records.insert', OWNER], ['records.update', MEMBER]]);
    await acknowledge();
    expect(db.tables.employee_compensation).toHaveLength(0);
    expect(pending()).toHaveLength(2);
  });

  it('leaves pay alone when there is no audit trail for the notice', async () => {
    seedNotice([]);
    await acknowledge();
    expect(db.tables.employee_compensation).toHaveLength(0);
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

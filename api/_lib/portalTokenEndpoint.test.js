import { describe, it, expect, vi, beforeEach } from 'vitest';

/*
 * /api/portal-token (kept under api/_lib: Vercel would deploy a file directly
 * in api/ as a function). What is pinned here: the document is looked up as
 * the caller, so a link can only be minted for a document their role may view;
 * the service role is used only to write the portal_tokens row.
 */

process.env.PORTAL_TOKEN_SECRET = 'x'.repeat(40);

// What the CALLER's RLS lets them see. `null` = the row is hidden from them.
let visible = { records: null, financial_documents: null };
let userToken = null;
const inserted = [];

function chain(table) {
  const q = {
    select: () => q, eq: () => q,
    maybeSingle: async () => ({ data: visible[table], error: null }),
  };
  return q;
}

vi.mock('./auth.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    requireUser: async () => ({ id: 'u-1', email: 'm@org.co' }),
    requireOrgRole: async (_u, orgId) => {
      if (orgId !== 'org-1') throw new real.HttpError(403, 'Not a member of this organization');
      return { role: 'member' };
    },
  };
});
vi.mock('./agent/db.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    userClient: (token) => { userToken = token; return { from: (t) => chain(t) }; },
  };
});
vi.mock('./supabaseAdmin.js', () => ({
  supabaseAdmin: () => ({
    from: (table) => {
      // The service role must never be used to FIND the document any more.
      if (table !== 'portal_tokens') throw new Error(`service role read ${table}`);
      return {
        insert: (row) => {
          inserted.push(row);
          return { select: () => ({ single: async () => ({ data: { jti: 'j-1', expires_at: '2030-01-01T00:00:00Z' }, error: null }) }) };
        },
      };
    },
  }),
}));

const { default: handler } = await import('../portal-token.js');

function post(body) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.statusCode = c; return this; },
      json(b) { resolve({ status: this.statusCode, body: b }); return this; },
    };
    handler({ method: 'POST', headers: { authorization: 'Bearer caller-jwt', host: 'app.test' }, body }, res);
  });
}

beforeEach(() => {
  visible = { records: null, financial_documents: null };
  userToken = null;
  inserted.length = 0;
});

describe('/api/portal-token', () => {
  it('mints a link for a record the caller can see, looked up with their own token', async () => {
    visible.records = { id: 'rec-1', recipient_email: 'cand@x.co' };
    const r = await post({ org_id: 'org-1', document_id: 'rec-1' });
    expect(r.status).toBe(200);
    expect(r.body.url).toMatch(/\/portal\/rec-1\?t=/);
    expect(userToken).toBe('caller-jwt');
    expect(inserted[0]).toMatchObject({ org_id: 'org-1', record_id: 'rec-1', financial_doc_id: null, recipient_email: 'cand@x.co' });
  });

  it('mints a link for a financial document the caller can see', async () => {
    visible.financial_documents = { id: 'inv-1', bill_to_email: 'buyer@x.co' };
    const r = await post({ org_id: 'org-1', document_id: 'inv-1', scope: 'view' });
    expect(r.status).toBe(200);
    expect(inserted[0]).toMatchObject({ record_id: null, financial_doc_id: 'inv-1', scope: 'view' });
  });

  it('refuses a document the caller\'s role may not view, exactly as if it did not exist', async () => {
    // The row exists, but RLS hides it from this member: the user client sees nothing.
    const r = await post({ org_id: 'org-1', document_id: 'inv-hidden' });
    expect(r.status).toBe(404);
    expect(r.body.error).toBe('Document not found in this organization');
    expect(inserted).toHaveLength(0);
  });

  it('still refuses non-members before any lookup', async () => {
    const r = await post({ org_id: 'org-2', document_id: 'rec-1' });
    expect(r.status).toBe(403);
    expect(userToken).toBeNull();
  });
});

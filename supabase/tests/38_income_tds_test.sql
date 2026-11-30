-- ============================================================================
-- Opstead · TDS a client withholds settles the invoice (0124)
--
--   · billed 2,50,000; received 2,45,000 with 5,000 TDS: the invoice is Paid
--   · the same receipt without its TDS leaves it Part Paid
--   · none of a fully laid receipt is revenue again
--   · EdgeBrain: money in is the cash; a sale without an invoice is cash + TDS
--
-- Everything runs in one transaction and rolls back at the end.
-- ============================================================================

\set QUIET on
\pset pager off
\pset tuples_only on
set client_min_messages = notice;

begin;

create or replace function pg_temp.check(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if coalesce(p_cond, false) then raise notice '  PASS  %', p_label;
  else raise exception 'FAIL  %', p_label; end if;
end $$;
create or replace function pg_temp.paid(p_doc uuid) returns numeric language sql as $$
  select amount_paid from public.financial_documents where id = p_doc
$$;
create or replace function pg_temp.st(p_doc uuid) returns text language sql as $$
  select status::text from public.financial_documents where id = p_doc
$$;
create or replace function pg_temp.m(p_key text, p_bucket text default '') returns numeric language sql as $$
  select value from public.brain_metrics where org_id = 'f38a0000-0000-0000-0000-00000000000a' and key = p_key and bucket = p_bucket
$$;

-- ─── Fixture ────────────────────────────────────────────────────────────────

insert into auth.users (id, email) values ('f3800000-0000-0000-0000-000000000001', 'owner@tds.test');
insert into organizations (id, company_name, owner_uid)
values ('f38a0000-0000-0000-0000-00000000000a', 'Org TDS', 'f3800000-0000-0000-0000-000000000001');
insert into memberships (org_id, user_id, role)
values ('f38a0000-0000-0000-0000-00000000000a', 'f3800000-0000-0000-0000-000000000001', 'owner');
insert into clients (id, org_id, name) values
  ('f38c0000-0000-0000-0000-000000000001', 'f38a0000-0000-0000-0000-00000000000a', 'Gateway'),
  ('f38c0000-0000-0000-0000-000000000002', 'f38a0000-0000-0000-0000-00000000000a', 'Walk-in');

insert into financial_documents (id, org_id, type, status, bill_to_name, doc_number, customer_id, issue_date, gst_enabled, gst_rate)
values ('f38d0000-0000-0000-0000-000000000001', 'f38a0000-0000-0000-0000-00000000000a', 'invoice', 'sent', 'Gateway', 'INV-1',
        'f38c0000-0000-0000-0000-000000000001', '2026-10-01', false, 0);
insert into document_line_items (org_id, document_id, position, description, quantity, rate)
values ('f38a0000-0000-0000-0000-00000000000a', 'f38d0000-0000-0000-0000-000000000001', 1, 'Work', 1, 250000);

-- ─── The cash alone ─────────────────────────────────────────────────────────

insert into income_entries (id, org_id, category, description, client_id, received_on, amount, original_amount)
values ('f38e0000-0000-0000-0000-000000000001', 'f38a0000-0000-0000-0000-00000000000a', 'product_sales', 'Receipt',
        'f38c0000-0000-0000-0000-000000000001', '2026-10-21', 245000, 245000);
select pg_temp.check(pg_temp.paid('f38d0000-0000-0000-0000-000000000001') = 245000
                     and pg_temp.st('f38d0000-0000-0000-0000-000000000001') = 'partially_paid',
  'the cash alone leaves the invoice Part Paid');

-- ─── With the TDS withheld ──────────────────────────────────────────────────

update income_entries set tds_amount = 5000, tds_rate = 2 where id = 'f38e0000-0000-0000-0000-000000000001';
select pg_temp.check(pg_temp.paid('f38d0000-0000-0000-0000-000000000001') = 250000
                     and pg_temp.st('f38d0000-0000-0000-0000-000000000001') = 'paid',
  'cash 2,45,000 + TDS 5,000 marks the 2,50,000 invoice Paid');
select pg_temp.check(app.client_receipt_unapplied_share('f38e0000-0000-0000-0000-000000000001') = 0,
  'none of the receipt is revenue again: the invoice is');

-- ─── EdgeBrain ──────────────────────────────────────────────────────────────

-- A sale with no invoice: 9,000 cash and 1,000 TDS.
insert into income_entries (id, org_id, category, description, client_id, received_on, amount, original_amount, tds_amount, tds_rate)
values ('f38e0000-0000-0000-0000-000000000002', 'f38a0000-0000-0000-0000-00000000000a', 'product_sales', 'Counter sale',
        'f38c0000-0000-0000-0000-000000000002', '2026-10-22', 9000, 9000, 1000, 10);
select app.brain_refresh_metrics('f38a0000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.m('cash.received') = 254000, 'money in is the cash: 2,45,000 + 9,000');
select pg_temp.check(pg_temp.m('revenue.total') = 260000, 'revenue: the invoice 2,50,000 + the sale 10,000 with its TDS');

-- ─── Mark Paid: its payment carries the TDS, money in does not ─────────────

delete from income_entries where id = 'f38e0000-0000-0000-0000-000000000001';
insert into income_entries (id, org_id, category, description, client_id, document_id, received_on, amount, original_amount, tds_amount, tds_rate)
values ('f38e0000-0000-0000-0000-000000000003', 'f38a0000-0000-0000-0000-00000000000a', 'product_sales', 'INV-1 paid',
        'f38c0000-0000-0000-0000-000000000001', 'f38d0000-0000-0000-0000-000000000001', '2026-10-21', 245000, 245000, 5000, 2);
insert into payments (org_id, document_id, amount, paid_on, method, note, confirmed_at)
values ('f38a0000-0000-0000-0000-00000000000a', 'f38d0000-0000-0000-0000-000000000001', 250000, '2026-10-21', 'UPI',
        'ledger:f38e0000-0000-0000-0000-000000000003', now());
select pg_temp.check(pg_temp.st('f38d0000-0000-0000-0000-000000000001') = 'paid', 'Mark Paid with TDS: the invoice is Paid');
select app.brain_refresh_metrics('f38a0000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.m('cash.received') = 254000, 'money in is still the cash, not the 2,50,000 payment');

rollback;

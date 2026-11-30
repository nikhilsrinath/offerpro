-- ─────────────────────────────────────────────────────────────────────────────
-- 0124 — TDS on money coming in: what the client withheld settles the invoice
--
-- A client paying an invoice usually withholds TDS and pays the rest: billed
-- ₹2,50,000, received ₹2,45,000, ₹5,000 deposited with the government in our
-- name (claimed back against Form 26AS). Recorded as the cash alone, the
-- invoice read Part Paid for ever, with ₹5,000 "owed" that never would be.
--
--   · income_entries.tds_amount   what the client withheld, in rupees. Not
--                                 inside `amount`, which stays the cash that
--                                 came in (as expenses.tds_amount, 0103).
--   · income_entries.tds_rate     the percentage it was worked out at, when it
--                                 was (null: typed as an amount).
--   · A receipt laid over a client's invoices (0110) lays the cash and the TDS:
--     app.settle_client_invoices takes amount + tds_amount, and
--     app.client_receipt_unapplied_share reads the share against the same.
--     Mark Paid's own payment on the invoice carries both (CashEntryModal).
--   · Headline totals (app.brain_refresh_metrics_totals): money in stays the
--     cash, so Mark Paid's payment is taken without its TDS; a sale received
--     without an invoice is the cash and the TDS.
--
-- Needs 0110. Safe to run again.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.income_entries add column if not exists tds_amount numeric(14,2) not null default 0;
alter table public.income_entries add column if not exists tds_rate numeric(5,2);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'income_entries_tds_amount_check') then
    alter table public.income_entries add constraint income_entries_tds_amount_check check (tds_amount >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'income_entries_tds_rate_check') then
    alter table public.income_entries add constraint income_entries_tds_rate_check
      check (tds_rate is null or (tds_rate >= 0 and tds_rate <= 100));
  end if;
end $$;

comment on column public.income_entries.tds_amount is
  'TDS the payer withheld (0124). Not inside amount, which is the cash received; with it, what was paid.';

-- ═════════════════════════════════════════════════════════════════════════════
-- 0110's, laying the cash and the TDS
-- ═════════════════════════════════════════════════════════════════════════════

create or replace function app.settle_client_invoices(p_org uuid, p_client uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_prev   text := coalesce(current_setting('app.settling_client', true), '');
  v_want   jsonb := '[]'::jsonb;
  v_ids    uuid[];
  v_room   numeric[];
  v_n      integer;
  v_i      integer := 1;
  v_left   numeric;
  v_take   numeric;
  rec      public.income_entries;
begin
  if p_org is null or p_client is null then return; end if;
  -- An organization being deleted takes everything with it; nothing to settle.
  if not exists (select 1 from public.organizations o where o.id = p_org) then return; end if;
  perform set_config('app.settling_client', 'on', true);

  -- The client's live invoices, oldest first, and what each still has room for
  -- once its own payments (not ours) are taken off.
  select array_agg(x.id order by x.issue_date, x.created_at, x.id),
         array_agg(x.room order by x.issue_date, x.created_at, x.id)
    into v_ids, v_room
    from (select f.id, f.issue_date, f.created_at,
                 greatest(coalesce(f.grand_total, 0) - coalesce((
                   select sum(p.amount) from public.payments p
                    where p.document_id = f.id and p.confirmed_at is not null
                      and coalesce(p.note, '') not like 'auto:%'), 0), 0) as room
            from public.financial_documents f
           where f.org_id = p_org and f.customer_id = p_client and f.type = 'invoice'
             and f.status::text not in ('draft', 'cancelled', 'declined', 'expired')) x;
  v_n := coalesce(array_length(v_ids, 1), 0);

  if v_n > 0 then
    for rec in
      select e.* from public.income_entries e
       where e.org_id = p_org and e.client_id = p_client and app.client_receipt_settles(e)
       order by e.received_on, e.created_at, e.id
    loop
      exit when v_i > v_n;
      -- Cash and the TDS the client withheld (0124): together what they paid.
      v_left := rec.amount + coalesce(rec.tds_amount, 0);
      while v_left > 0 and v_i <= v_n loop
        v_take := least(v_left, v_room[v_i]);
        if v_take > 0 then
          v_want := v_want || jsonb_build_array(jsonb_build_object(
            'doc', v_ids[v_i], 'note', 'auto:' || rec.id, 'amount', v_take, 'paid_on', rec.received_on,
            'method', app.payment_method_label(rec.payment_method),
            'reference', coalesce(nullif(to_jsonb(rec) ->> 'receipt_number', ''), nullif(rec.reference, ''))));
          v_room[v_i] := v_room[v_i] - v_take;
          v_left := v_left - v_take;
        end if;
        if v_room[v_i] <= 0 then v_i := v_i + 1; end if;
      end loop;
    end loop;
  end if;

  -- Ours that are no longer wanted: on this client's invoices, recording this
  -- client's receipts, or orphaned (the receipt gone, or its client no longer
  -- the invoice's).
  delete from public.payments p
   where p.org_id = p_org and coalesce(p.note, '') like 'auto:%'
     and (exists (select 1 from public.financial_documents f where f.id = p.document_id and f.customer_id = p_client)
          or exists (select 1 from public.income_entries e where e.id::text = substr(p.note, 6) and e.client_id = p_client)
          or not exists (select 1 from public.income_entries e
                           join public.financial_documents f on f.id = p.document_id
                          where e.id::text = substr(p.note, 6) and e.client_id = f.customer_id))
     and not exists (
       select 1 from jsonb_to_recordset(v_want) w(doc uuid, note text, amount numeric, paid_on date, method text, reference text)
        where w.doc = p.document_id and w.note = p.note and w.amount = p.amount and w.paid_on = p.paid_on
          and w.method is not distinct from p.method and w.reference is not distinct from p.reference);

  insert into public.payments (org_id, document_id, amount, paid_on, method, reference, note, confirmed_at)
  select p_org, w.doc, w.amount, w.paid_on, w.method, w.reference, w.note, now()
    from jsonb_to_recordset(v_want) w(doc uuid, note text, amount numeric, paid_on date, method text, reference text)
   where not exists (
     select 1 from public.payments p
      where p.document_id = w.doc and p.note = w.note and p.amount = w.amount and p.paid_on = w.paid_on
        and p.method is not distinct from w.method and p.reference is not distinct from w.reference);

  perform set_config('app.settling_client', v_prev, true);
end $$;
revoke all on function app.settle_client_invoices(uuid, uuid) from public;

-- The share of a receipt that is revenue: what was not laid over an invoice.
create or replace function app.client_receipt_unapplied_share(p_entry uuid)
returns numeric language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(i.amount, 0) + coalesce(i.tds_amount, 0) <= 0 then 1
              else greatest(0, 1 - coalesce((select sum(p.amount) from public.payments p
                                              where p.note = 'auto:' || i.id::text
                                                and p.confirmed_at is not null), 0)
                                   / (i.amount + coalesce(i.tds_amount, 0))) end
    from public.income_entries i where i.id = p_entry
$$;
revoke all on function app.client_receipt_unapplied_share(uuid) from public;

-- ═════════════════════════════════════════════════════════════════════════════
-- 0110's headline totals: money in is the cash; a sale is the cash and the TDS
-- ═════════════════════════════════════════════════════════════════════════════

create or replace function app.brain_refresh_metrics_totals(p_org uuid)
returns integer language plpgsql set search_path = public, pg_temp as $fn$
declare
  v_pay_docs  numeric;  -- confirmed payments on invoices (not ours: those are cash-book money)
  v_pay_adv   numeric;  -- confirmed payments on proformas (advances)
  v_book_rev  numeric;  -- cash book, revenue treatments
  v_book_cap  numeric;  -- cash book, funding / loans / deposits
  v_book_oth  numeric;  -- cash book, refunds and anything else
  v_exp_paid  numeric;
  v_in        numeric;
  v_out       numeric;
  v_inv_net   numeric;
  v_direct    numeric;
  v_applied   numeric;
  v_n_in      integer;
  v_n_out     integer;
  v_all       jsonb;
begin
  v_all := jsonb_build_array(
    coalesce(app.brain_resource('financial_documents'), 'financial_documents'),
    coalesce(app.brain_resource('income_entries'), 'income_entries'),
    coalesce(app.brain_resource('expenses'), 'expenses'),
    coalesce(app.brain_resource('purchase_invoices'), 'purchase_invoices'));

  -- ── money in ──
  select coalesce(sum(p.amount) filter (where f.type <> 'proforma'), 0),
         coalesce(sum(p.amount) filter (where f.type = 'proforma'), 0),
         count(*)
    into v_pay_docs, v_pay_adv, v_n_in
    from public.payments p
    join public.financial_documents f on f.id = p.document_id
   where p.org_id = p_org and p.confirmed_at is not null
     and coalesce(p.note, '') not like 'auto:%'
     and not (f.type = 'invoice' and p.method = 'Advance'
              and coalesce(p.note, '') like 'Advance received against proforma %'
              and coalesce(f.payload ->> 'converted_from', '') <> '');
  -- Mark Paid's payment on the invoice is the cash and the TDS the client
  -- withheld (0124); money in is the cash alone.
  v_pay_docs := v_pay_docs - coalesce((
    select sum(i.tds_amount) from public.income_entries i
     where i.org_id = p_org and i.document_id is not null and i.tds_amount > 0
       and exists (select 1 from public.payments p
                    where p.document_id = i.document_id and p.note = 'ledger:' || i.id::text
                      and p.confirmed_at is not null)), 0);

  select coalesce(sum(i.amount) filter (where i.treatment in ('revenue', 'other_income')), 0),
         coalesce(sum(i.amount) filter (where i.treatment = 'capital_in'), 0),
         coalesce(sum(i.amount) filter (where i.treatment not in ('revenue', 'other_income', 'capital_in')), 0),
         v_n_in + count(*)
    into v_book_rev, v_book_cap, v_book_oth, v_n_in
    from public.income_entries i
   where i.org_id = p_org
     and (i.document_id is null
          or not exists (select 1 from public.payments p
                          where p.document_id = i.document_id and p.confirmed_at is not null
                            and coalesce(p.note, '') not like 'auto:%'));

  -- ── money out ── every expense actually paid. A vendor bill's payment IS one
  -- of these (0080, 0093); the bill's amount_paid is only a figure worked out
  -- from them, so it is not added again.
  select coalesce(sum(e.amount), 0), count(*) into v_exp_paid, v_n_out
    from public.expenses e
   where e.org_id = p_org and coalesce(e.status, 'paid') <> 'pending';

  v_in  := v_pay_docs + v_pay_adv + v_book_rev + v_book_cap + v_book_oth;
  v_out := v_exp_paid;

  -- ── revenue ──
  select coalesce(sum(coalesce(f.taxable_amount, f.grand_total)), 0) into v_inv_net
    from public.financial_documents f
   where f.org_id = p_org and f.type = 'invoice' and f.status not in ('draft', 'cancelled');

  -- With the TDS withheld (0124): the sale is what was paid, not the cash alone.
  select coalesce(sum(i.net_amount + coalesce(i.tds_amount, 0)), 0) into v_direct
    from public.income_entries i
   where i.org_id = p_org and i.document_id is null and i.treatment in ('revenue', 'other_income');
  -- What a client's receipts paid of their invoices is the invoices' money.
  select coalesce(sum(p.amount), 0) into v_applied
    from public.payments p
   where p.org_id = p_org and p.confirmed_at is not null and coalesce(p.note, '') like 'auto:%';
  v_direct := greatest(v_direct - v_applied, 0);

  delete from public.brain_metrics
   where org_id = p_org and key = 'cash.paid_out_by_source' and bucket = 'vendor_bills';

  insert into public.brain_metrics (org_id, key, bucket, value, dims, definition, resource)
  values
    (p_org, 'cash.net', '', v_in - v_out,
     jsonb_build_object('requires', v_all, 'received', v_in, 'paid_out', v_out),
     'NET CASH — the answer to "net cash", "cash position", "how much money have we made or lost '
     'in cash". All money received less all money paid out, all time: cash.received minus '
     'cash.paid_out. The same figure as the Net cash tile on the dashboard. Quote it as given.',
     'financial_documents'),
    (p_org, 'cash.received', '', v_in,
     jsonb_build_object('requires', v_all, 'entries', v_n_in),
     'All money received, all time, gross: confirmed invoice payments, proforma advances and every '
     'cash-book receipt (sales, funding, refunds). Each rupee once — a client receipt laid over an '
     'invoice, or a cash-book line that records an invoice payment, is not added again. Split in '
     'cash.received_by_source.',
     'financial_documents'),
    (p_org, 'cash.paid_out', '', v_out,
     jsonb_build_object('requires', v_all, 'entries', v_n_out),
     'All money paid out, all time, gross: every expense actually paid (pending ones excluded), '
     'vendor payments and advances included. Split in cash.paid_out_by_source.',
     'financial_documents'),
    (p_org, 'cash.received_by_source', 'invoice_payments', v_pay_docs, jsonb_build_object('requires', v_all),
     'Money in: confirmed payments recorded on invoices.', 'financial_documents'),
    (p_org, 'cash.received_by_source', 'proforma_advances', v_pay_adv, jsonb_build_object('requires', v_all),
     'Money in: advances confirmed against proforma invoices.', 'financial_documents'),
    (p_org, 'cash.received_by_source', 'cash_book_revenue', v_book_rev, jsonb_build_object('requires', v_all),
     'Money in: cash-book receipts from sales and services, including client receipts that pay invoices.',
     'financial_documents'),
    (p_org, 'cash.received_by_source', 'cash_book_funding', v_book_cap, jsonb_build_object('requires', v_all),
     'Money in: funding, loans and deposits received. Cash, not revenue.', 'financial_documents'),
    (p_org, 'cash.received_by_source', 'cash_book_other', v_book_oth, jsonb_build_object('requires', v_all),
     'Money in: refunds and other receipts that are neither revenue nor funding.', 'financial_documents'),
    (p_org, 'cash.paid_out_by_source', 'expenses', v_exp_paid, jsonb_build_object('requires', v_all),
     'Money out: every expense actually paid, vendor payments and advances included.', 'financial_documents'),
    (p_org, 'revenue.total', '', v_inv_net + v_direct,
     jsonb_build_object('requires', jsonb_build_array(v_all -> 0, v_all -> 1),
                        'invoiced_net', v_inv_net, 'direct_net', v_direct),
     'TOTAL REVENUE — the answer to "total revenue", "how much have we earned", "sales". Everything '
     'earned, all time, net of GST: issued invoices (drafts and cancelled excluded) plus revenue '
     'received without an invoice. A client''s receipt that pays their invoice is not counted again. '
     'Funding and refunds are not revenue and are not in it. Whether the invoices are paid is a '
     'separate question — see revenue.outstanding.',
     'financial_documents')
  on conflict (org_id, key, bucket) do update
     set value = excluded.value, dims = excluded.dims, definition = excluded.definition,
         resource = excluded.resource;

  -- ── corrections: a draft has not been billed to anyone ──
  update public.brain_metrics m
     set value = s.billed,
         definition = 'Total invoiced, including GST, whether or not it has been paid. Issued invoices '
                      'only: drafts and cancelled invoices are excluded.'
    from (select coalesce(sum(grand_total), 0) as billed
            from public.financial_documents
           where org_id = p_org and type = 'invoice' and status not in ('draft', 'cancelled')) s
   where m.org_id = p_org and m.key = 'revenue.billed' and m.bucket = '';

  update public.brain_metrics m
     set value = s.owed,
         definition = 'Invoiced and not yet collected (grand_total minus amount_paid) on issued invoices. '
                      'Drafts and cancelled invoices are excluded: nobody owes those.'
    from (select coalesce(sum(greatest(grand_total - amount_paid, 0)), 0) as owed
            from public.financial_documents
           where org_id = p_org and type = 'invoice' and status not in ('draft', 'cancelled')) s
   where m.org_id = p_org and m.key = 'revenue.outstanding' and m.bucket = '';

  return 10;
end $fn$;
revoke all on function app.brain_refresh_metrics_totals(uuid) from public;

-- The receipts are laid again now, with any TDS already recorded.
do $$
declare r record;
begin
  for r in select distinct org_id, client_id from public.income_entries where client_id is not null loop
    perform app.settle_client_invoices(r.org_id, r.client_id);
  end loop;
end $$;

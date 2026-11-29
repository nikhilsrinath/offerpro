-- ============================================================================
-- Opstead · Employment stints: leaving and joining again keeps both (0123)
--
--   · a new employee gets one open stint from their date of joining
--   · End Employment closes it, with the exit date and reason
--   · joining again on a later date opens a second stint; the first stays
--   · Revert with no new date reopens the stint (the exit was a mistake)
--   · a corrected date of joining moves the current stint, not an earlier one
--   · stints never overlap; the current one is ended only by End Employment
--   · correcting the latest stint corrects the employee record; an earlier
--     one touches nothing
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

create or replace function pg_temp.raises(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return true;
end $$;

-- ─── Fixture ────────────────────────────────────────────────────────────────

insert into auth.users (id, email) values ('f3700000-0000-0000-0000-000000000001', 'owner@stints.test');
insert into organizations (id, company_name, owner_uid) values
  ('f37a0000-0000-0000-0000-00000000000a', 'Org T', 'f3700000-0000-0000-0000-000000000001');
insert into memberships (org_id, user_id, role) values
  ('f37a0000-0000-0000-0000-00000000000a', 'f3700000-0000-0000-0000-000000000001', 'owner');

insert into employees (id, org_id, full_name, role, start_date) values
  ('f37e0000-0000-0000-0000-000000000001', 'f37a0000-0000-0000-0000-00000000000a', 'Ajith', 'Digital Marketer', '2025-02-01'),
  ('f37e0000-0000-0000-0000-000000000002', 'f37a0000-0000-0000-0000-00000000000a', 'Lu', 'Designer', '2025-03-01');

-- ─── Joining ────────────────────────────────────────────────────────────────

select pg_temp.check(
  (select count(*) = 1 and min(started_on) = '2025-02-01' and bool_and(ended_on is null)
     from employment_stints where employee_id = 'f37e0000-0000-0000-0000-000000000001'),
  'a new employee has one open stint from their date of joining');

-- ─── Leaving ────────────────────────────────────────────────────────────────

update employees set exited_at = '2025-06-30', exit_reason = 'Resigned'
 where id = 'f37e0000-0000-0000-0000-000000000001';
select pg_temp.check(
  (select ended_on = '2025-06-30' and exit_reason = 'Resigned' and role = 'Digital Marketer'
     from employment_stints where employee_id = 'f37e0000-0000-0000-0000-000000000001'),
  'End Employment closes the stint with the exit date, reason and role');

-- ─── Joining again ──────────────────────────────────────────────────────────

update employees set exited_at = null, exit_reason = null, start_date = '2026-05-01'
 where id = 'f37e0000-0000-0000-0000-000000000001';
select pg_temp.check(
  (select count(*) = 2 from employment_stints where employee_id = 'f37e0000-0000-0000-0000-000000000001'),
  'joining again on a later date opens a second stint');
select pg_temp.check(
  (select ended_on = '2025-06-30' and exit_reason = 'Resigned'
     from employment_stints where employee_id = 'f37e0000-0000-0000-0000-000000000001' and started_on = '2025-02-01'),
  'the first stint keeps its dates and reason');
select pg_temp.check(
  (select ended_on is null from employment_stints
    where employee_id = 'f37e0000-0000-0000-0000-000000000001' and started_on = '2026-05-01'),
  'the second stint is open');

-- ─── Corrections ────────────────────────────────────────────────────────────

update employees set start_date = '2026-05-04' where id = 'f37e0000-0000-0000-0000-000000000001';
select pg_temp.check(
  (select array_agg(started_on order by started_on) = array['2025-02-01', '2026-05-04']::date[]
     from employment_stints where employee_id = 'f37e0000-0000-0000-0000-000000000001'),
  'a corrected date of joining moves the current stint only');

select pg_temp.check(
  pg_temp.raises($q$update employees set start_date = '2025-06-01' where id = 'f37e0000-0000-0000-0000-000000000001'$q$),
  'a date of joining inside an earlier stint is refused');

update employment_stints set started_on = '2026-05-02'
 where employee_id = 'f37e0000-0000-0000-0000-000000000001' and ended_on is null;
select pg_temp.check(
  (select start_date = '2026-05-02' from employees where id = 'f37e0000-0000-0000-0000-000000000001'),
  'correcting the current stint corrects Date of Joining');

update employment_stints set exit_reason = 'Moved city'
 where employee_id = 'f37e0000-0000-0000-0000-000000000001' and started_on = '2025-02-01';
select pg_temp.check(
  (select start_date = '2026-05-02' and exited_at is null and exit_reason is null
     from employees where id = 'f37e0000-0000-0000-0000-000000000001'),
  'correcting an earlier stint leaves the employee record alone');

select pg_temp.check(
  pg_temp.raises($q$update employment_stints set ended_on = '2026-10-01'
                     where employee_id = 'f37e0000-0000-0000-0000-000000000001' and ended_on is null$q$),
  'the current stint cannot be ended from the history');

select pg_temp.check(
  pg_temp.raises($q$insert into employment_stints (org_id, employee_id, started_on, ended_on)
                     values ('f37a0000-0000-0000-0000-00000000000a', 'f37e0000-0000-0000-0000-000000000001', '2025-06-01', '2025-08-01')$q$),
  'an earlier stint overlapping another is refused');

insert into employment_stints (org_id, employee_id, started_on, ended_on, exit_reason)
values ('f37a0000-0000-0000-0000-00000000000a', 'f37e0000-0000-0000-0000-000000000001', '2024-01-01', '2024-06-30', 'Contract ended');
select pg_temp.check(
  (select count(*) = 3 from employment_stints where employee_id = 'f37e0000-0000-0000-0000-000000000001')
  and (select start_date = '2026-05-02' from employees where id = 'f37e0000-0000-0000-0000-000000000001'),
  'adding an earlier stint keeps the employee record as it is');

-- ─── Revert ─────────────────────────────────────────────────────────────────

update employees set exited_at = '2026-01-31', exit_reason = 'Oops' where id = 'f37e0000-0000-0000-0000-000000000002';
update employees set exited_at = null, exit_reason = null where id = 'f37e0000-0000-0000-0000-000000000002';
select pg_temp.check(
  (select count(*) = 1 and bool_and(ended_on is null and exit_reason is null and started_on = '2025-03-01')
     from employment_stints where employee_id = 'f37e0000-0000-0000-0000-000000000002'),
  'Revert with no new date reopens the stint');

rollback;

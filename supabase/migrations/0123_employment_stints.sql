-- ─────────────────────────────────────────────────────────────────────────────
-- 0123 — Employment stints: every time someone worked here, not just the last
--
-- An employee has one record (one id, one Employee ID) however many times they
-- join. Leaving set exited_at; joining again (rejoinEmployee) cleared it and
-- laid the new date of joining over the old one, so the earlier stint was
-- gone: its dates, its exit reason, and the gap. Tenure counted the months
-- they were away, and pay for the first stint sat on no employment at all.
--
--   · employment_stints   one row per stint: started_on, ended_on (empty =
--                         still here), the exit reason, and the role and
--                         department they held. A person's stints never
--                         overlap, and at most one is open.
--   · employees stays the record of now: start_date is the current (latest)
--     stint's start, exited_at its end. Everything that reads them keeps
--     working.
--   · The two are kept in step both ways, by triggers:
--       employees → stints   End Employment closes the latest stint; joining
--                            again with a new date of joining after it opens a
--                            new one; Revert without one reopens it (the exit
--                            was a mistake); a corrected date of joining, role
--                            or department moves the latest stint with it.
--       stints → employees   correcting the latest stint's dates (Employment
--                            History) corrects the date of joining and, for a
--                            former employee, the exit date and reason.
--     Earlier stints are history only: adding or correcting one touches
--     nothing else.
--   · Read as employees are (any member); written by those who can write
--     employees; deleted by owner/admin. Audited.
--   · Everyone gets their present record as their first stint.
--
-- Needs 0001, 0002, 0003, 0020. Safe to run again.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.employment_stints (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  employee_id     uuid not null references public.employees(id) on delete cascade,
  started_on      date not null,
  ended_on        date,
  exit_reason     text,
  role            text,
  department_id   uuid references public.departments(id) on delete set null,
  note            text check (note is null or length(note) <= 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint employment_stints_dates check (ended_on is null or ended_on >= started_on)
);
create index if not exists employment_stints_org_idx on public.employment_stints (org_id);
create index if not exists employment_stints_emp_idx on public.employment_stints (employee_id, started_on);
-- One open stint a person: two would each claim to be now.
create unique index if not exists employment_stints_one_open
  on public.employment_stints (employee_id) where ended_on is null;

alter table public.employment_stints enable row level security;
alter table public.employment_stints force row level security;

drop policy if exists employment_stints_select on public.employment_stints;
create policy employment_stints_select on public.employment_stints for select to authenticated
  using (app.is_member(org_id));
drop policy if exists employment_stints_insert on public.employment_stints;
create policy employment_stints_insert on public.employment_stints for insert to authenticated
  with check (app.can_write(org_id));
drop policy if exists employment_stints_update on public.employment_stints;
create policy employment_stints_update on public.employment_stints for update to authenticated
  using (app.can_write(org_id)) with check (app.can_write(org_id));
drop policy if exists employment_stints_delete on public.employment_stints;
create policy employment_stints_delete on public.employment_stints for delete to authenticated
  using (app.is_admin(org_id));

grant select, insert, update, delete on public.employment_stints to authenticated;

-- ─── Guard: same organization, no overlap ───────────────────────────────────

create or replace function app.employment_stint_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_clash record;
begin
  if not exists (select 1 from public.employees e where e.id = new.employee_id and e.org_id = new.org_id) then
    raise exception 'That employee is not in this organization.' using errcode = '42501';
  end if;
  select s.started_on, s.ended_on into v_clash
    from public.employment_stints s
   where s.employee_id = new.employee_id
     and s.id <> new.id
     and daterange(s.started_on, s.ended_on, '[]') && daterange(new.started_on, new.ended_on, '[]')
   limit 1;
  if found then
    raise exception 'Those dates overlap their employment from % to %.',
      to_char(v_clash.started_on, 'DD Mon YYYY'),
      coalesce(to_char(v_clash.ended_on, 'DD Mon YYYY'), 'now')
      using errcode = '23P01';
  end if;
  new.exit_reason := nullif(btrim(new.exit_reason), '');
  new.role := nullif(btrim(new.role), '');
  new.note := nullif(btrim(new.note), '');
  new.updated_at := now();
  return new;
end $$;
revoke execute on function app.employment_stint_guard() from public;

drop trigger if exists employment_stints_guard on public.employment_stints;
create trigger employment_stints_guard
  before insert or update on public.employment_stints
  for each row execute function app.employment_stint_guard();

-- ─── employees → stints ─────────────────────────────────────────────────────
-- `app.stint_sync` marks a write made by one side of the sync, so the other
-- side does not echo it back.

create or replace function app.employee_stint_sync()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_start  date := coalesce(new.start_date, new.created_at::date, current_date);
  v_end    date := new.exited_at::date;
  v_latest public.employment_stints%rowtype;
begin
  if coalesce(current_setting('app.stint_sync', true), '') = 'stints' then
    return null;
  end if;

  select * into v_latest from public.employment_stints
   where employee_id = new.id order by started_on desc limit 1;

  perform set_config('app.stint_sync', 'employees', true);

  if tg_op = 'INSERT' or v_latest.id is null then
    insert into public.employment_stints (org_id, employee_id, started_on, ended_on, exit_reason, role, department_id)
    values (new.org_id, new.id, v_start,
            case when v_end is null then null else greatest(v_end, v_start) end,
            case when v_end is null then null else new.exit_reason end,
            new.role, new.department_id);

  elsif old.exited_at is null and new.exited_at is not null then
    -- End Employment: the latest stint ends, with the role they left in.
    update public.employment_stints
       set ended_on = greatest(v_end, started_on), exit_reason = new.exit_reason,
           role = new.role, department_id = new.department_id
     where id = v_latest.id;

  elsif old.exited_at is not null and new.exited_at is null then
    if new.start_date is not null and v_latest.ended_on is not null
       and new.start_date > v_latest.ended_on then
      -- Joined again, on a date after they left: a new stint.
      insert into public.employment_stints (org_id, employee_id, started_on, role, department_id)
      values (new.org_id, new.id, new.start_date, new.role, new.department_id);
    else
      -- Revert: the exit is undone, the stint runs on.
      update public.employment_stints
         set ended_on = null, exit_reason = null,
             started_on = coalesce(new.start_date, started_on),
             role = new.role, department_id = new.department_id
       where id = v_latest.id;
    end if;

  else
    -- Still here, or still gone: corrections follow onto the latest stint.
    update public.employment_stints
       set started_on    = coalesce(new.start_date, started_on),
           ended_on      = case when new.exited_at is null then ended_on
                                else greatest(v_end, coalesce(new.start_date, started_on)) end,
           exit_reason   = case when new.exited_at is null then exit_reason else new.exit_reason end,
           role          = case when new.exited_at is null then new.role else role end,
           department_id = case when new.exited_at is null then new.department_id else department_id end
     where id = v_latest.id
       and (started_on is distinct from coalesce(new.start_date, started_on)
            or (new.exited_at is not null and (ended_on is distinct from greatest(v_end, coalesce(new.start_date, started_on))
                                               or exit_reason is distinct from new.exit_reason))
            or (new.exited_at is null and (role is distinct from new.role
                                           or department_id is distinct from new.department_id)));
  end if;

  perform set_config('app.stint_sync', '', true);
  return null;
end $$;
revoke execute on function app.employee_stint_sync() from public;

drop trigger if exists employees_stint_sync_ins on public.employees;
create trigger employees_stint_sync_ins
  after insert on public.employees
  for each row execute function app.employee_stint_sync();
drop trigger if exists employees_stint_sync_upd on public.employees;
create trigger employees_stint_sync_upd
  after update of start_date, exited_at, exit_reason, role, department_id on public.employees
  for each row
  when (old.start_date is distinct from new.start_date
        or old.exited_at is distinct from new.exited_at
        or old.exit_reason is distinct from new.exit_reason
        or old.role is distinct from new.role
        or old.department_id is distinct from new.department_id)
  execute function app.employee_stint_sync();

-- ─── stints → employees ─────────────────────────────────────────────────────
-- Only the latest stint is the employee record's; an earlier one is history.

create or replace function app.stint_employee_sync()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_emp    public.employees%rowtype;
  v_latest public.employment_stints%rowtype;
begin
  if coalesce(current_setting('app.stint_sync', true), '') = 'employees' then
    return null;
  end if;

  select * into v_emp from public.employees where id = new.employee_id;
  if not found then return null; end if;
  select * into v_latest from public.employment_stints
   where employee_id = new.employee_id order by started_on desc limit 1;
  if v_latest.id is distinct from new.id then return null; end if;

  if v_emp.exited_at is null and new.ended_on is not null then
    raise exception 'They are still employed: end their current employment with End Employment.'
      using errcode = '22023';
  end if;
  if v_emp.exited_at is not null and new.ended_on is null then
    raise exception 'They have left: their latest employment needs an end date. Use Revert to bring them back.'
      using errcode = '22023';
  end if;

  perform set_config('app.stint_sync', 'stints', true);
  update public.employees
     set start_date  = new.started_on,
         exited_at   = case when exited_at is null then null
                            when exited_at::date = new.ended_on then exited_at
                            else new.ended_on::timestamptz end,
         exit_reason = case when exited_at is null then exit_reason else new.exit_reason end
   where id = new.employee_id
     and (start_date is distinct from new.started_on
          or (exited_at is not null and (exited_at::date is distinct from new.ended_on
                                         or exit_reason is distinct from new.exit_reason)));
  perform set_config('app.stint_sync', '', true);
  return null;
end $$;
revoke execute on function app.stint_employee_sync() from public;

drop trigger if exists employment_stints_employee_sync on public.employment_stints;
create trigger employment_stints_employee_sync
  after insert or update on public.employment_stints
  for each row execute function app.stint_employee_sync();

-- ─── Audit, realtime ────────────────────────────────────────────────────────

drop trigger if exists employment_stints_audit on public.employment_stints;
create trigger employment_stints_audit
  after insert or update or delete on public.employment_stints
  for each row execute function app.write_audit();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public'
                        and tablename = 'employment_stints') then
    alter publication supabase_realtime add table public.employment_stints;
  end if;
end $$;

-- ─── Everyone's present record becomes their first stint ───────────────────
-- Marked as coming from employees, so someone with no date of joining is not
-- given one (the stint falls back to the day they were added).

do $$
begin
  perform set_config('app.stint_sync', 'employees', true);
  insert into public.employment_stints (org_id, employee_id, started_on, ended_on, exit_reason, role, department_id)
  select e.org_id, e.id,
         coalesce(e.start_date, e.created_at::date),
         case when e.exited_at is null then null
              else greatest(e.exited_at::date, coalesce(e.start_date, e.created_at::date)) end,
         case when e.exited_at is null then null else nullif(btrim(e.exit_reason), '') end,
         nullif(btrim(e.role), ''), e.department_id
    from public.employees e
   where not exists (select 1 from public.employment_stints s where s.employee_id = e.id);
  perform set_config('app.stint_sync', '', true);
end $$;

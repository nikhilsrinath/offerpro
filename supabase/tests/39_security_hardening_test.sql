-- ============================================================================
-- Opstead · Security hardening (0127)
--
--   · portal passwords and join codes keep their exact shape and alphabet,
--     and come out different every call
--   · a library document can only name a file in its own organization's folder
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

-- ─── 1. Generated credentials ──────────────────────────────────────────────

select pg_temp.check(
  (select bool_and(app.new_portal_password() ~ '^[abcdefghjkmnpqrstuvwxyz2-9]{4}-[abcdefghjkmnpqrstuvwxyz2-9]{4}-[abcdefghjkmnpqrstuvwxyz2-9]{4}$')
     from generate_series(1, 200)),
  'portal passwords keep the xxxx-xxxx-xxxx shape and the unambiguous alphabet');

select pg_temp.check(
  (select count(distinct p) = 200 from (select app.new_portal_password() as p from generate_series(1, 200)) s),
  'portal passwords do not repeat');

select pg_temp.check(
  (select bool_and(app.new_join_code() ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$') from generate_series(1, 200)),
  'join codes keep the 8-character unambiguous alphabet');

select pg_temp.check(
  (select count(distinct c) = 200 from (select app.new_join_code() as c from generate_series(1, 200)) s),
  'join codes do not repeat');

select pg_temp.check(
  (select count(distinct ch) >= 28 from (
     select substr(app.new_join_code(), i, 1) as ch from generate_series(1, 100), generate_series(1, 8) i) s),
  'join codes draw on (nearly) the whole alphabet');

-- ─── 2. Library file paths ─────────────────────────────────────────────────

insert into auth.users (id, email) values
  ('f3500000-0000-0000-0000-000000000001', 'owner@libpath.test');
insert into organizations (id, company_name, owner_uid) values
  ('f3500000-0000-0000-0000-00000000000a', 'Lib Org A', 'f3500000-0000-0000-0000-000000000001'),
  ('f3500000-0000-0000-0000-00000000000b', 'Lib Org B', 'f3500000-0000-0000-0000-000000000001');

insert into library_documents (org_id, title, file_name, size_bytes, storage_path)
values ('f3500000-0000-0000-0000-00000000000a', 'Own file', 'a.pdf', 10,
        'f3500000-0000-0000-0000-00000000000a/0f0f0f0f-0000-4000-8000-000000000001.pdf');
select pg_temp.check(true, 'a file in the org''s own folder is stored');

do $$
begin
  begin
    insert into library_documents (org_id, title, file_name, size_bytes, storage_path)
    values ('f3500000-0000-0000-0000-00000000000a', 'Other org''s file', 'b.pdf', 10,
            'f3500000-0000-0000-0000-00000000000b/0f0f0f0f-0000-4000-8000-000000000002.pdf');
    raise exception 'FAIL  a path in another org''s folder was accepted';
  exception when insufficient_privilege then
    raise notice '  PASS  a path in another org''s folder is refused';
  end;

  begin
    update library_documents
       set storage_path = 'f3500000-0000-0000-0000-00000000000a/../f3500000-0000-0000-0000-00000000000b/x.pdf'
     where title = 'Own file';
    raise exception 'FAIL  a traversal path was accepted on update';
  exception when insufficient_privilege then
    raise notice '  PASS  a traversal path is refused on update';
  end;
end $$;

update library_documents set extraction_status = 'ready' where title = 'Own file';
select pg_temp.check(true, 'an update that does not touch the path is unaffected');

rollback;

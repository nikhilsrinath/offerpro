-- ─────────────────────────────────────────────────────────────────────────────
-- 0125 — Social: the project's own accounts
--
-- Competitors (0119) keep their handles; the brand the project runs social
-- for had nowhere to keep its own. Social › Overview now lists them.
--
--   · social_accounts   one account: the platform, the handle, and a link to
--                       the profile (built from the handle when left empty).
--                       A brand may run more than one account on a platform
--                       (a page per city), so nothing is unique.
--
-- Phase 2 connects these to Meta / LinkedIn; the connection will live here.
--
-- Exactly as the other Social tables: the `tasks` permission, the project's
-- current members read and write too, deleting needs tasks.delete; the same
-- guard (app.social_guard, 0119), audited, realtime.
--
-- Needs 0119. Safe to run again.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.social_accounts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  project_id  uuid not null references public.projects(id) on delete cascade,
  platform    text not null
              check (platform in ('facebook', 'instagram', 'linkedin', 'x', 'youtube',
                                  'google_business', 'whatsapp', 'threads', 'pinterest', 'other')),
  handle      text check (handle is null or length(handle) <= 200),
  url         text check (url is null or (length(url) <= 500 and url ~* '^https?://')),
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint social_accounts_named check (coalesce(btrim(handle), '') <> '' or coalesce(btrim(url), '') <> '')
);
create index if not exists social_accounts_project_idx on public.social_accounts (project_id);

do $mig$
declare t text := 'social_accounts';
begin
  execute format('drop trigger if exists %1$s_guard on public.%1$I', t);
  execute format('create trigger %1$s_guard before insert or update on public.%1$I
                    for each row execute function app.social_guard()', t);
  execute format('drop trigger if exists %1$s_freeze_org on public.%1$I', t);
  execute format('create trigger %1$s_freeze_org before update on public.%1$I
                    for each row execute function app.freeze_org_id()', t);
  execute format('drop trigger if exists %1$s_audit on public.%1$I', t);
  execute format('create trigger %1$s_audit after insert or update or delete on public.%1$I
                    for each row execute function app.write_audit()', t);

  execute format('select app.secure_tenant_table(%L::regclass, %L)', 'public.' || t, 'tasks');
  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  execute format('grant all on public.%I to service_role', t);

  execute format('drop policy if exists %1$s_member_select on public.%1$I', t);
  execute format('create policy %1$s_member_select on public.%1$I
                    for select to authenticated using (app.is_on_project(project_id))', t);
  execute format('drop policy if exists %1$s_member_insert on public.%1$I', t);
  execute format('create policy %1$s_member_insert on public.%1$I
                    for insert to authenticated with check (app.is_on_project(project_id))', t);
  execute format('drop policy if exists %1$s_member_update on public.%1$I', t);
  execute format('create policy %1$s_member_update on public.%1$I
                    for update to authenticated using (app.is_on_project(project_id))
                    with check (app.is_on_project(project_id))', t);

  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
    execute format('alter publication supabase_realtime add table public.%I', t);
  end if;
end $mig$;

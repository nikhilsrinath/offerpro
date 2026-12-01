-- ─────────────────────────────────────────────────────────────────────────────
-- 0126 — Public site: who downloaded the product catalogue
--
-- opstead.in asks for a name and an email before the Product Catalogue PDF
-- downloads. Each request is one row here, for the team to follow up.
--
--   · catalogue_requests   name, email, where on the site it was asked from,
--                          and when. Nothing is granted on the table: no
--                          visitor can read, change or list it. The team reads
--                          it in the Supabase dashboard (service role).
--
--   · request_catalogue()  the only way in, granted to anon. It trims and
--                          checks the input and turns away a flood: the same
--                          address more than 5 times in an hour, or more than
--                          300 requests site-wide in an hour. It returns
--                          nothing a visitor could use to learn about others.
--
-- Safe to run again.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.catalogue_requests (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 120),
  email       text not null check (length(email) between 3 and 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source      text check (source is null or length(source) <= 60),
  created_at  timestamptz not null default now()
);

create index if not exists catalogue_requests_email_idx on public.catalogue_requests (lower(email), created_at desc);
create index if not exists catalogue_requests_created_idx on public.catalogue_requests (created_at desc);

alter table public.catalogue_requests enable row level security;
-- No policies on purpose: anon and authenticated see nothing.
revoke all on public.catalogue_requests from anon, authenticated;

create or replace function public.request_catalogue(p_name text, p_email text, p_source text default null)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name   text := btrim(coalesce(p_name, ''));
  v_email  text := lower(btrim(coalesce(p_email, '')));
  v_source text := nullif(left(btrim(coalesce(p_source, '')), 60), '');
begin
  if length(v_name) < 1 or length(v_name) > 120 then
    raise exception 'Please enter your name.' using errcode = '22023';
  end if;
  if length(v_email) > 254 or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Please enter a valid email address.' using errcode = '22023';
  end if;

  if (select count(*) from public.catalogue_requests
       where lower(email) = v_email and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.catalogue_requests
       where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'Too many requests. Please try again later.' using errcode = '54000';
  end if;

  insert into public.catalogue_requests (name, email, source) values (v_name, v_email, v_source);
  return true;
end $$;

revoke all on function public.request_catalogue(text, text, text) from public;
grant execute on function public.request_catalogue(text, text, text) to anon, authenticated;

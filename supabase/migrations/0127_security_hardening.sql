-- ─────────────────────────────────────────────────────────────────────────────
-- 0127 — Security hardening from the Nov 2026 audit
--
-- 1. Portal passwords and join codes from a cryptographic generator.
--    app.new_portal_password() (0031) and app.new_join_code() (0030) picked
--    characters with random(), which is a statistical PRNG, not a source for
--    secrets. Same alphabets, same lengths and the same xxxx-xxxx-xxxx /
--    XXXXXXXX shapes, so nothing a person reads or types changes; only where
--    the randomness comes from. Two bytes per character keeps the modulo bias
--    under 0.01% (65536 mod 31 = 2).
--
-- 2. A library document's file must live in its own organization's folder.
--    api/library.js downloads storage_path with the service role, so the path
--    is the only thing keeping one org's row from naming another org's file.
--    The app always writes '<org_id>/<uuid>.<ext>' (libraryService.js); this
--    makes that the rule. A trigger rather than a CHECK constraint, so rows
--    already stored are never re-validated by an unrelated update.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1 ────────────────────────────────────────────────────────────────────────
-- pgcrypto lives in `extensions` on Supabase (public in the local test harness);
-- the search_path covers both.

create or replace function app.new_portal_password()
returns text language sql volatile
set search_path = public, extensions, pg_temp
as $$
  select string_agg(chunk, '-' order by grp) from (
    select (g - 1) / 4 as grp,
           string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789',
                             ((get_byte(r.b, (g - 1) * 2) * 256 + get_byte(r.b, (g - 1) * 2 + 1)) % 31) + 1, 1),
                      '' order by g) as chunk
      from (select gen_random_bytes(24) as b) r, generate_series(1, 12) g
     group by (g - 1) / 4
  ) parts;
$$;

comment on function app.new_portal_password() is
  'A readable 14-character password (xxxx-xxxx-xxxx, 31-letter alphabet), from '
  'gen_random_bytes. Around 2^59 of entropy, ample for a credential handed over '
  'once and changed on first use.';

create or replace function app.new_join_code()
returns text language sql volatile
set search_path = public, extensions, pg_temp
as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789',
                           ((get_byte(r.b, (g - 1) * 2) * 256 + get_byte(r.b, (g - 1) * 2 + 1)) % 31) + 1, 1),
                    '' order by g)
    from (select gen_random_bytes(16) as b) r, generate_series(1, 8) g;
$$;

-- ── 2 ────────────────────────────────────────────────────────────────────────

create or replace function app.library_path_guard()
returns trigger language plpgsql
set search_path = public, pg_temp
as $$
begin
  if split_part(new.storage_path, '/', 1) is distinct from new.org_id::text
     or new.storage_path ~ '(^|/)\.\.?(/|$)' then
    raise exception 'A library file must be stored in its own organization''s folder.'
      using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists library_documents_path_guard on public.library_documents;
create trigger library_documents_path_guard
  before insert or update of storage_path, org_id on public.library_documents
  for each row execute function app.library_path_guard();

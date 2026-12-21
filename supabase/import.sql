-- Temporary: one-time import of the documents that live in the Claude page.
-- Guarded by a short-lived token (only its SHA-256 is stored). Removed again by import_done.sql.
create table if not exists private.gsd_import_token (
  one boolean primary key default true check (one),
  token_hash text not null,
  expires_at timestamptz not null
);

create or replace function private.gsd_import_ok(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.gsd_import_token t
    where t.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and t.expires_at > now());
$$;

create or replace function public.gsd_import(p_token text, p_docs jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d jsonb; n int := 0;
begin
  if not private.gsd_import_ok(p_token) then
    raise exception 'Import is closed.' using errcode = 'P0001';
  end if;
  if p_docs is null or jsonb_typeof(p_docs) <> 'array' then
    raise exception 'docs must be an array' using errcode = '22023';
  end if;
  for d in select * from jsonb_array_elements(p_docs) loop
    insert into public.docs as t (col, id, data, deleted) values (d ->> 'col', d ->> 'id', d -> 'data', false)
      on conflict (col, id) do update set data = excluded.data, deleted = false;
    n := n + 1;
  end loop;
  return jsonb_build_object('imported', n);
end $$;

create or replace function public.gsd_import_dump(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.gsd_import_ok(p_token) then
    raise exception 'Import is closed.' using errcode = 'P0001';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('col', t.col, 'id', t.id, 'data', t.data, 'deleted', t.deleted) order by t.col, t.id), '[]'::jsonb)
          from public.docs t);
end $$;

grant execute on function public.gsd_import(text, jsonb) to anon;
grant execute on function public.gsd_import_dump(text) to anon;

-- GSD list: database for the standalone app.
-- One owner, one table of documents that mirrors the app's collections
-- (tasks, projects, sections, labels, filters, meta). Safe to run more than once.
-- It only creates things. Rows are never removed from the table: the app hides a document by setting its "deleted" flag.

create schema if not exists private;   -- not exposed through the API, and no API role may use it

-- ---------------------------------------------------------------- documents
create table if not exists public.docs (
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  constraint docs_pkey primary key (col, id),
  constraint docs_col_ok check (col in ('tasks', 'projects', 'sections', 'labels', 'filters', 'meta')),
  constraint docs_id_ok check (length(id) between 1 and 200),
  constraint docs_data_ok check (jsonb_typeof(data) = 'object')
);
create index if not exists docs_updated_at_idx on public.docs (updated_at);
comment on table public.docs is 'GSD list documents. col = collection, id = document id, data = the document. deleted rows are tombstones kept so that every device learns about a deletion.';

create or replace function private.gsd_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
create or replace trigger docs_touch before insert or update on public.docs
  for each row execute function private.gsd_touch();

-- ---------------------------------------------------------------- the single owner
create table if not exists private.gsd_owner (
  one boolean primary key default true check (one),
  user_id uuid not null,
  created_at timestamptz not null default now()
);
-- One-time setup code (only its SHA-256 is stored). Whoever holds an unused code may set the owner's sign-in, once.
create table if not exists private.gsd_setup (
  one boolean primary key default true check (one),
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

create or replace function public.gsd_is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.gsd_owner o where o.user_id = (select auth.uid()));
$$;
grant execute on function public.gsd_is_owner() to authenticated;

alter table public.docs enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs' and policyname = 'docs_owner_select') then
    create policy docs_owner_select on public.docs for select to authenticated using ((select public.gsd_is_owner()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs' and policyname = 'docs_owner_insert') then
    create policy docs_owner_insert on public.docs for insert to authenticated with check ((select public.gsd_is_owner()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs' and policyname = 'docs_owner_update') then
    create policy docs_owner_update on public.docs for update to authenticated using ((select public.gsd_is_owner())) with check ((select public.gsd_is_owner()));
  end if;
end $$;
-- Row level security is the gate: the policies above exist for signed-in users only, so nobody else gets a single row.
grant select, insert, update on public.docs to authenticated;

-- Live updates for the owner's devices.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;

-- ---------------------------------------------------------------- writes
-- Deep merge: objects merge key by key, everything else (arrays, strings, numbers, null) replaces.
create or replace function public.gsd_jsonb_merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  k text; v jsonb; res jsonb;
begin
  if a is null or b is null or jsonb_typeof(a) <> 'object' or jsonb_typeof(b) <> 'object' then
    return coalesce(b, a);
  end if;
  res := a;
  for k, v in select * from jsonb_each(b) loop
    if jsonb_typeof(v) = 'object' and jsonb_typeof(res -> k) = 'object' then
      res := res || jsonb_build_object(k, public.gsd_jsonb_merge(res -> k, v));
    else
      res := res || jsonb_build_object(k, v);
    end if;
  end loop;
  return res;
end $$;

-- Applies a list of writes in order, in one transaction, as the signed-in owner (row level security applies).
-- ops: [{ "op": "set" | "update" | "remove", "col": "...", "id": "...", "data": {...} }]
-- "remove" hides a document (deleted = true) and keeps the row, so every device learns about it.
-- Returns { rows: [the resulting documents], rejected: [{ i, reason }] }.
create or replace function public.gsd_apply(ops jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  o jsonb; r public.docs%rowtype; i int := -1;
  c text; d text; kind text; body jsonb;
  rows jsonb := '[]'::jsonb; rejected jsonb := '[]'::jsonb;
begin
  if ops is null or jsonb_typeof(ops) <> 'array' then
    raise exception 'ops must be an array' using errcode = '22023';
  end if;
  for o in select * from jsonb_array_elements(ops) loop
    i := i + 1;
    c := o ->> 'col'; d := o ->> 'id'; kind := o ->> 'op'; body := o -> 'data';
    if c is null or c not in ('tasks', 'projects', 'sections', 'labels', 'filters', 'meta')
       or d is null or length(d) < 1 or length(d) > 200
       or kind is null or kind not in ('set', 'update', 'remove')
       or (kind <> 'remove' and (body is null or jsonb_typeof(body) <> 'object')) then
      rejected := rejected || jsonb_build_object('i', i, 'reason', 'invalid');
      continue;
    end if;
    if kind = 'set' then
      insert into public.docs as t (col, id, data, deleted) values (c, d, body, false)
        on conflict (col, id) do update set data = excluded.data, deleted = false
        returning t.* into r;
    elsif kind = 'update' then
      update public.docs t set data = public.gsd_jsonb_merge(t.data, body)
        where t.col = c and t.id = d and not t.deleted
        returning t.* into r;
      if not found then
        select t.* into r from public.docs t where t.col = c and t.id = d;
        if not found then
          if c = 'meta' then
            insert into public.docs as t (col, id, data, deleted) values (c, d, body, false)
              on conflict (col, id) do update set data = public.gsd_jsonb_merge(t.data, excluded.data), deleted = false
              returning t.* into r;
          else
            rejected := rejected || jsonb_build_object('i', i, 'reason', 'missing');
            continue;
          end if;
        end if;
        -- when the row is a tombstone, the removal wins: the tombstone is returned unchanged
      end if;
    else
      update public.docs t set deleted = true where t.col = c and t.id = d and not t.deleted returning t.* into r;
      if not found then
        select t.* into r from public.docs t where t.col = c and t.id = d;
        if not found then continue; end if;
      end if;
    end if;
    rows := rows || jsonb_build_object('col', r.col, 'id', r.id, 'data', r.data, 'deleted', r.deleted, 'updated_at', r.updated_at);
  end loop;
  return jsonb_build_object('rows', rows, 'rejected', rejected);
end $$;
grant execute on function public.gsd_apply(jsonb) to authenticated;
grant execute on function public.gsd_jsonb_merge(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------- sign-in setup
-- Tells the sign-in screen whether the owner account exists yet. Nothing else is revealed.
create or replace function public.gsd_setup_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('owner', exists (select 1 from private.gsd_owner), 'open', exists (select 1 from private.gsd_setup s where s.used_at is null));
$$;
grant execute on function public.gsd_setup_state() to anon, authenticated;

-- No public sign-ups: an account can only be created by gsd_claim_owner below.
create or replace function private.gsd_guard_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('gsd.claiming', true), '') <> '1' then
    raise exception 'Sign-ups are closed for this app.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create or replace trigger gsd_guard_signup before insert on auth.users
  for each row execute function private.gsd_guard_signup();

-- Sets the sign-in of the one owner. Needs an unused one-time setup code, and uses it up.
-- First use creates the account. A later use (after a new code was stored, see README, "Forgotten password")
-- gives the same account a new email and password, so every task stays where it is.
-- The password is hashed here with bcrypt; it is never stored or logged in plain text.
create or replace function public.gsd_claim_owner(p_email text, p_password text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_hash text;
begin
  perform pg_advisory_xact_lock(hashtext('gsd_claim_owner'));
  select s.code_hash into v_hash from private.gsd_setup s where s.used_at is null;
  if v_hash is null or p_code is null or v_hash <> encode(sha256(convert_to(p_code, 'UTF8')), 'hex') then
    raise exception 'This setup link is not valid or was already used. Sign in, or ask Claude for a new link.' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(v_email) > 254 then
    raise exception 'Enter a valid email address.' using errcode = 'P0001';
  end if;
  if p_password is null or length(p_password) < 8 then
    raise exception 'Use a password with at least 8 characters.' using errcode = 'P0001';
  end if;
  if octet_length(p_password) > 72 then
    raise exception 'Use a password with at most 72 characters.' using errcode = 'P0001';
  end if;
  select o.user_id into v_uid from private.gsd_owner o;
  if v_uid is not null and exists (select 1 from auth.users u where u.id = v_uid) then
    update auth.users u set email = v_email, encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
        email_confirmed_at = coalesce(u.email_confirmed_at, now()), updated_at = now()
      where u.id = v_uid;
    update auth.identities i set identity_data = i.identity_data || jsonb_build_object('email', v_email, 'email_verified', true), updated_at = now()
      where i.user_id = v_uid and i.provider = 'email';
  else
    v_uid := gen_random_uuid();
    perform set_config('gsd.claiming', '1', true);
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
        extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
        '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
        '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), v_uid, v_uid::text,
        jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
        'email', now(), now(), now());
    perform set_config('gsd.claiming', '', true);
    insert into private.gsd_owner (user_id) values (v_uid)
      on conflict (one) do update set user_id = excluded.user_id, created_at = now();
  end if;
  update private.gsd_setup s set used_at = now() where s.one;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.gsd_claim_owner(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------- hardening
-- The private tables are only reached through the functions above.
alter table private.gsd_owner enable row level security;
alter table private.gsd_setup enable row level security;

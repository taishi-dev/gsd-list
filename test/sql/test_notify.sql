-- Local tests only: tells the test stand-in about row changes, the way Supabase Realtime would.
create or replace function private.test_notify() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_notify('gsd_docs', json_build_object('op', tg_op, 'col', coalesce(new.col, old.col), 'id', coalesce(new.id, old.id))::text);
  return null;
end $$;
create or replace trigger test_notify after insert or update or delete on public.docs for each row execute function private.test_notify();

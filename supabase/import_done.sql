-- Closes the one-time import door.
-- (Optional. The door is already closed once its token has expired. Running this file asks for a confirmation in Supabase.)
drop function if exists public.gsd_import(text, jsonb);
-- (Optional. The door is already closed once its token has expired. Running this file asks for a confirmation in Supabase.)
drop function if exists public.gsd_import_dump(text);
-- (Optional. The door is already closed once its token has expired. Running this file asks for a confirmation in Supabase.)
drop function if exists private.gsd_import_ok(text);
drop table if exists private.gsd_import_token;

-- Optional verification after running supabase.sql. Read-only checks.
-- Every result should be true.
select
 not has_schema_privilege('anon','hokky_private','USAGE') as guest_no_private_schema,
 not has_schema_privilege('authenticated','hokky_private','USAGE') as editor_no_private_schema,
 not has_table_privilege('anon','hokky_private.events','SELECT') as guest_no_direct_events,
 not has_table_privilege('authenticated','hokky_private.events','UPDATE') as editor_no_direct_update,
 not has_function_privilege('anon','public.hk_save(uuid,jsonb,integer)','EXECUTE') as guest_no_save,
 not has_function_privilege('anon','public.hk_publish(uuid,integer,text,text)','EXECUTE') as guest_no_publish,
 not has_function_privilege('anon','public.hk_upload(uuid,text,text,text)','EXECUTE') as guest_no_upload,
 not has_function_privilege('anon','public.hk_list()','EXECUTE') as guest_no_list,
 has_function_privilege('anon','public.hk_guest(uuid,text)','EXECUTE') as guest_may_open_link;
select relname,relrowsecurity from pg_class where relnamespace='hokky_private'::regnamespace and relkind='r';
-- Verify actual RLS and RPC roles with separate accounts and a guest session.

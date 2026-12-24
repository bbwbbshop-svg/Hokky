-- HOKKY v0.2.0 — run ONE time in a fresh Supabase project as postgres.
-- No service_role key is necessary on the website. Do not expose hokky_private in Data API settings.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema hokky_private;
revoke all on schema hokky_private from public, anon, authenticated;
create table hokky_private.owners(user_id uuid primary key references auth.users(id) on delete cascade);
create table hokky_private.events(
 id uuid primary key default gen_random_uuid(),
 token uuid unique not null default gen_random_uuid(),
 draft jsonb not null, published jsonb, mode text not null default 'link' check(mode in ('link','password','private')),
 password_hash text, rev integer not null default 1, updated_at timestamptz not null default now()
);
create table hokky_private.members(
 event_id uuid references hokky_private.events(id) on delete cascade,
 user_id uuid references auth.users(id) on delete cascade,
 role text not null check(role in ('editor','viewer')), primary key(event_id,user_id)
);
create table hokky_private.media(
 id uuid primary key default gen_random_uuid(), event_id uuid not null references hokky_private.events(id) on delete cascade,
 name text not null, mime text not null, data text not null, created_at timestamptz not null default now()
);
alter table hokky_private.owners enable row level security;
alter table hokky_private.events enable row level security;
alter table hokky_private.members enable row level security;
alter table hokky_private.media enable row level security;
revoke all on all tables in schema hokky_private from public, anon, authenticated;
create function hokky_private.is_owner() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from hokky_private.owners where user_id=auth.uid())
$$;
create function hokky_private.can_edit(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select hokky_private.is_owner() or exists(select 1 from hokky_private.members where event_id=p_id and user_id=auth.uid() and role='editor')
$$;
create function hokky_private.can_view(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select hokky_private.is_owner() or exists(select 1 from hokky_private.members where event_id=p_id and user_id=auth.uid())
$$;
create function hokky_private.check_doc(p_doc jsonb) returns void language plpgsql set search_path='' as $$
begin
 if p_doc is null or jsonb_typeof(p_doc) is distinct from 'object' or jsonb_typeof(p_doc->'tabs') is distinct from 'array' or length(coalesce(p_doc->>'name','')) not between 1 and 200 or octet_length(p_doc::text)>1000000 then raise exception 'Неверный формат или размер мероприятия'; end if;
 if jsonb_array_length(p_doc->'tabs')<1 or jsonb_array_length(p_doc->'tabs')>100 then raise exception 'Допустимо от 1 до 100 вкладок'; end if;
end $$;
create function hokky_private.authorized_guest(p_token uuid,p_password text) returns uuid language plpgsql stable security definer set search_path='' as $$
declare e hokky_private.events%rowtype;
begin
 select * into e from hokky_private.events where token=p_token and published is not null;
 if not found then return null; end if;
 if e.mode='link' or hokky_private.can_view(e.id) then return e.id; end if;
 if e.mode='password' and p_password is not null and octet_length(p_password)<=72 and e.password_hash=extensions.crypt(p_password,e.password_hash) then return e.id; end if;
 return null;
end $$;
create function public.hk_me() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('owner',hokky_private.is_owner(),'email',coalesce(auth.jwt()->>'email',''),'uid',auth.uid())
$$;
create function public.hk_list() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'token',token,'name',draft->>'name','date',draft->>'date','place',draft->>'place','published',published is not null,'mode',mode,'updated_at',updated_at) order by updated_at desc),'[]'::jsonb) from hokky_private.events where hokky_private.can_edit(id)
$$;
create function public.hk_get(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e hokky_private.events%rowtype;
begin
 if not hokky_private.can_edit(p_id) then raise exception 'Нет доступа'; end if;
 select * into strict e from hokky_private.events where id=p_id;
 return jsonb_build_object('id',e.id,'token',e.token,'draft',e.draft,'published',e.published,'mode',e.mode,'rev',e.rev,'updated_at',e.updated_at);
end $$;
create function public.hk_create(p_doc jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not hokky_private.is_owner() then raise exception 'Только владелец'; end if;
 perform hokky_private.check_doc(p_doc);
 insert into hokky_private.events(draft) values(p_doc) returning id into v_id;
 return v_id;
end $$;
create function public.hk_save(p_id uuid,p_doc jsonb,p_rev integer) returns integer language plpgsql security definer set search_path='' as $$
declare v_rev integer;
begin
 if not hokky_private.can_edit(p_id) then raise exception 'Нет доступа'; end if;
 perform hokky_private.check_doc(p_doc);
 update hokky_private.events set draft=p_doc,rev=rev+1,updated_at=now() where id=p_id and rev=p_rev returning rev into v_rev;
 if not found then raise exception 'Конфликт версий: другой редактор сохранил изменения. Скопируйте свои правки и обновите страницу.'; end if;
 return v_rev;
end $$;
create function public.hk_publish(p_id uuid,p_rev integer,p_mode text,p_password text) returns integer language plpgsql security definer set search_path='' as $$
declare e hokky_private.events%rowtype; v_mode text; v_hash text; v_tabs jsonb; v_rev integer;
begin
 if not hokky_private.can_edit(p_id) then raise exception 'Нет доступа'; end if;
 select * into strict e from hokky_private.events where id=p_id for update;
 if e.rev is distinct from p_rev then raise exception 'Конфликт версий: обновите мероприятие'; end if;
 v_mode:=e.mode; v_hash:=e.password_hash;
 if p_mode is not null and hokky_private.is_owner() then
  if p_mode not in ('link','password','private') then raise exception 'Недопустимый режим'; end if;
  v_mode:=p_mode;
  if v_mode='password' then
   if coalesce(p_password,'')<>'' then
    if octet_length(p_password) not between 12 and 72 then raise exception 'Пароль: от 12 до 72 байт'; end if;
    v_hash:=extensions.crypt(p_password,extensions.gen_salt('bf',10));
   elsif v_hash is null then raise exception 'Укажите пароль'; end if;
  else v_hash:=null; end if;
 end if;
 select coalesce(jsonb_agg(t order by ord),'[]'::jsonb) into v_tabs from jsonb_array_elements(e.draft->'tabs') with ordinality as x(t,ord) where coalesce(t->>'hidden','false')<>'true';
 if jsonb_array_length(v_tabs)=0 then raise exception 'Нужна хотя бы одна видимая вкладка'; end if;
 update hokky_private.events set published=jsonb_set(draft,'{tabs}',v_tabs),mode=v_mode,password_hash=v_hash,rev=rev+1,updated_at=now() where id=p_id returning rev into v_rev;
 return v_rev;
end $$;
create function public.hk_unpublish(p_id uuid,p_rev integer) returns integer language plpgsql security definer set search_path='' as $$
declare v_rev integer;
begin
 if not hokky_private.can_edit(p_id) then raise exception 'Нет доступа'; end if;
 update hokky_private.events set published=null,rev=rev+1,updated_at=now() where id=p_id and rev=p_rev returning rev into v_rev;
 if not found then raise exception 'Конфликт версий'; end if;
 return v_rev;
end $$;
create function public.hk_delete(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin if not hokky_private.is_owner() then raise exception 'Только владелец'; end if; delete from hokky_private.events where id=p_id; end $$;
create function public.hk_members(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb;
begin
 if not hokky_private.is_owner() then raise exception 'Только владелец'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('email',u.email,'role',m.role,'id',m.user_id)),'[]'::jsonb) into r from hokky_private.members m join auth.users u on u.id=m.user_id where m.event_id=p_id;
 return r;
end $$;
create function public.hk_set_member(p_id uuid,p_email text,p_role text) returns void language plpgsql security definer set search_path='' as $$
declare u_id uuid;
begin
 if not hokky_private.is_owner() then raise exception 'Только владелец'; end if;
 select id into u_id from auth.users where lower(email)=lower(trim(p_email)) and email_confirmed_at is not null;
 if u_id is null then raise exception 'Создайте и подтвердите эту учётную запись в Supabase Authentication → Users'; end if;
 if p_role='remove' then delete from hokky_private.members where event_id=p_id and user_id=u_id;
 elsif p_role in ('editor','viewer') then insert into hokky_private.members(event_id,user_id,role) values(p_id,u_id,p_role) on conflict(event_id,user_id) do update set role=excluded.role;
 else raise exception 'Недопустимая роль'; end if;
end $$;
create function public.hk_guest(p_token uuid,p_password text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e hokky_private.events%rowtype;
begin
 select * into e from hokky_private.events where token=p_token and published is not null;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 if hokky_private.authorized_guest(p_token,p_password) is null then return jsonb_build_object('status',case when e.mode='password' then 'password' else 'private' end); end if;
 return jsonb_build_object('status','ok','doc',e.published,'updated_at',e.updated_at);
end $$;
create function public.hk_upload(p_id uuid,p_name text,p_mime text,p_data text) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not hokky_private.can_edit(p_id) then raise exception 'Нет доступа'; end if;
 if p_mime not in ('image/jpeg','image/png','image/webp','image/gif','application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain') or length(coalesce(p_data,'')) not between 1 and 6990508 or length(coalesce(p_name,'')) not between 1 and 200 then raise exception 'Неподдерживаемый тип или размер файла (до 5 МБ)'; end if;
 -- Serialize quota checks across uploads per event.
 perform 1 from hokky_private.events where id=p_id for update;
 if coalesce((select sum(length(data)) from hokky_private.media where event_id=p_id),0)+length(p_data)>70000000 then raise exception 'Лимит данных проекта: около 50 МБ'; end if;
 insert into hokky_private.media(event_id,name,mime,data) values(p_id,p_name,p_mime,p_data) returning id into v_id;
 return v_id;
end $$;
create function public.hk_media(p_media uuid,p_token uuid,p_password text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m hokky_private.media%rowtype; p jsonb; v_id uuid;
begin
 select * into m from hokky_private.media where id=p_media;
 if not found then raise exception 'Файл недоступен'; end if;
 if not hokky_private.can_edit(m.event_id) then
  v_id:=hokky_private.authorized_guest(p_token,p_password);
  if v_id is null or v_id<>m.event_id then raise exception 'Файл недоступен'; end if;
  select published into p from hokky_private.events where id=v_id;
  if not coalesce(jsonb_path_exists(p,'$.tabs[*].blocks[*].files[*] ? (@.id == $id)',jsonb_build_object('id',p_media::text)),false)
    and not coalesce(jsonb_path_exists(p,'$.tabs[*].blocks[*].tasks[*].files[*] ? (@.id == $id)',jsonb_build_object('id',p_media::text)),false) then raise exception 'Файл недоступен'; end if;
 end if;
 return jsonb_build_object('name',m.name,'mime',m.mime,'data',m.data);
end $$;
revoke all on all functions in schema hokky_private from public, anon, authenticated;
-- All public RPCs: explicitly revoke automatic grants before allowing only intended roles.
do $$
declare f record;
begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('hk_me','hk_list','hk_get','hk_create','hk_save','hk_publish','hk_unpublish','hk_delete','hk_members','hk_set_member','hk_guest','hk_upload','hk_media') loop
  execute format('revoke all on function %s from public, anon, authenticated',f.signature);
  execute format('grant execute on function %s to authenticated',f.signature);
 end loop;
end $$;
grant execute on function public.hk_guest(uuid,text), public.hk_media(uuid,uuid,text) to anon;
commit;
-- Then, separately, after creating your confirmed user in Authentication → Users:
-- insert into hokky_private.owners(user_id) select id from auth.users where lower(email)=lower('YOUR_EMAIL');

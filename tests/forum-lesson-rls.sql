\set ON_ERROR_STOP on
-- Isolated PostgreSQL fixture for Supabase role/schema contracts; no production credentials.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema storage;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth,storage to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
create table public.profiles(id uuid primary key references auth.users(id),display_name text,is_admin boolean default false);
create table storage.buckets(id text primary key,name text not null,public boolean not null,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text not null,unique(bucket_id,name));
alter table storage.objects enable row level security;
grant select,insert,update,delete on storage.objects to authenticated;
\ir ../supabase/course-enrollments.sql
\ir ../supabase/course-curriculum.sql
\ir ../supabase/lesson-forum.sql
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000004');
insert into public.profiles values
('00000000-0000-0000-0000-000000000001','Admin',true),('00000000-0000-0000-0000-000000000002','Student A',false),('00000000-0000-0000-0000-000000000003','Student B',false),('00000000-0000-0000-0000-000000000004','Non-member',false);
insert into public.course_enrollments(course_id,user_id) values ('price-action-preview','00000000-0000-0000-0000-000000000002'),('price-action-preview','00000000-0000-0000-0000-000000000003');
insert into public.course_modules(id,course_id,title) values('10000000-0000-0000-0000-000000000001','price-action-preview','Reversals');
insert into public.course_lessons(id,module_id,title,duration_seconds) values('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','MTR lesson',1200);
set role anon;
do $$begin
 begin perform id from public.forum_topics;raise exception 'Guest read allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$declare t uuid; path text;begin
 t:=public.forum_create_topic(null,'20000000-0000-0000-0000-000000000001',null,'MTR question','Private discussion','question',1122);
 perform set_config('test.forum.topic',t::text,false);
 if (select video_seconds from public.forum_topics where id=t)<>1122 then raise exception 'Timestamp missing';end if;
 begin perform public.forum_create_topic(null,null,null,'No lesson','Forbidden','question');raise exception 'Non-lesson topic allowed';exception when insufficient_privilege then null;end;
 begin perform public.forum_reply(t,'Fake official',null,true);raise exception 'Official spoof';exception when insufficient_privilege then null;end;
 begin update public.forum_topics set locked=true where id=t;raise exception 'Direct write allowed';exception when insufficient_privilege then null;end;
 begin perform 1 from ta_forum_private.rate_events;raise exception 'Rate data leaked';exception when insufficient_privilege then null;end;
 path:=public.forum_reserve_image(t,'webp');perform set_config('test.forum.path',path,false);
 insert into storage.objects(bucket_id,name) values('forum-charts',path);
 begin insert into storage.objects(bucket_id,name) values('forum-charts','unreserved.webp');raise exception 'Unreserved upload allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
do $$declare t uuid:=current_setting('test.forum.topic')::uuid;begin
 if exists(select 1 from public.forum_topics) or exists(select 1 from public.forum_attachments) or exists(select 1 from storage.objects where bucket_id='forum-charts') then raise exception 'Non-member access leaked';end if;
 begin perform public.forum_reply(t,'Unauthorized');raise exception 'Non-member replied';exception when insufficient_privilege then null;end;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$declare t uuid:=current_setting('test.forum.topic')::uuid;begin
 if not exists(select 1 from public.forum_topics where id=t) then raise exception 'Peer denied';end if;
 perform public.forum_reply(t,'Peer reply');
 if not exists(select 1 from storage.objects where name=current_setting('test.forum.path')) then raise exception 'Chart denied';end if;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$declare t uuid:=current_setting('test.forum.topic')::uuid;begin
 perform public.forum_reply(t,'Official answer',null,true);
 if (select official_count from public.forum_topics where id=t)<>1 or (select reply_count from public.forum_topics where id=t)<>2 then raise exception 'Wrong counts';end if;
 perform public.forum_moderate('lock',t,null,true);
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$declare t uuid:=current_setting('test.forum.topic')::uuid;begin
 begin perform public.forum_reply(t,'Locked reply');raise exception 'Lock ignored';exception when others then if sqlerrm<>'Topic closed' then raise;end if;end;
end$$;
reset role;
delete from public.course_enrollments where user_id='00000000-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$begin
 if exists(select 1 from public.forum_topics) or exists(select 1 from public.forum_posts) or exists(select 1 from public.forum_attachments) or exists(select 1 from storage.objects where bucket_id='forum-charts') then raise exception 'Revoked access leaked';end if;
end$$;
reset role;
\echo PASS lesson-only forum permissions, timestamps, private charts and enrollment revocation

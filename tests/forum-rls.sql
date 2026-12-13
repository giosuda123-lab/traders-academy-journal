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
\ir ../supabase/premium-forum.sql
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000004');
insert into public.profiles values
('00000000-0000-0000-0000-000000000001','Admin',true),('00000000-0000-0000-0000-000000000002','Student A',false),('00000000-0000-0000-0000-000000000003','Student B',false),('00000000-0000-0000-0000-000000000004','Non-member',false);
insert into public.course_enrollments(course_id,user_id) values ('price-action-preview','00000000-0000-0000-0000-000000000002'),('price-action-preview','00000000-0000-0000-0000-000000000003');
insert into public.course_modules(id,course_id,title) values('10000000-0000-0000-0000-000000000001','price-action-preview','Reversals');
insert into public.course_lessons(id,module_id,title,duration_seconds) values('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','MTR lesson',1200);
set role anon;
do $$begin
 if (select count(*) from public.forum_categories)<>0 then raise exception 'Guest can read private categories';end if;
 if (select count(*) from public.forum_topics)<>0 then raise exception 'Guest can read private topics';end if;
 if public.forum_me()<>'guest' then raise exception 'Guest role wrong';end if;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$declare t uuid; c uuid; path text; begin
 if (select count(*) from public.forum_categories)<60 then raise exception 'Seed taxonomy missing';end if;
 if public.forum_me()<>'student' then raise exception 'Student role wrong';end if;
 if jsonb_array_length(public.forum_curriculum()->'lessons')<>1 then raise exception 'Enrollment curriculum not visible';end if;
 t:=public.forum_create_topic(null,'20000000-0000-0000-0000-000000000001',null,'MTR მაგალითი','A private price action question','question',1122,'{"instrument":"ES","timeframe":"5m"}');
 perform set_config('test.forum.topic',t::text,false);
 if (select video_seconds from public.forum_topics where id=t)<>1122 then raise exception 'Timestamp not saved';end if;
 if (select count(*) from public.forum_list(p_query=>'price action'))<>1 then raise exception 'Search failed';end if;
 c:=public.forum_category_request((select id from public.forum_categories where slug='students'),'ES Study group','Student study','group');
 perform set_config('test.forum.category',c::text,false);
 if (select status from public.forum_categories where id=c)<>'pending' then raise exception 'Approval default not enforced';end if;
 begin perform public.forum_create_topic(c,null,null,'Pending test','Forbidden','discussion');raise exception 'Pending allowed';exception when insufficient_privilege then null;end;
 begin update public.forum_topics set pinned=true where id=t;raise exception 'Direct moderation allowed';exception when insufficient_privilege then null;end;
 begin perform public.forum_reply(t,'fake official',null,true);raise exception 'Official role spoofed';exception when insufficient_privilege then null;end;
 path:=public.forum_reserve_image(t,'webp');perform set_config('test.forum.path',path,false);
 insert into storage.objects(bucket_id,name) values('forum-charts',path);
 begin insert into storage.objects(bucket_id,name) values('forum-charts','unreserved.webp');raise exception 'Unreserved upload allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
do $$declare t uuid:=current_setting('test.forum.topic')::uuid;begin
 if exists(select 1 from public.forum_topics where id=t) then raise exception 'Non-member saw private topic';end if;
 if exists(select 1 from public.forum_list(p_query=>'private')) then raise exception 'Search leaked private topic';end if;
 if exists(select 1 from storage.objects where bucket_id='forum-charts') then raise exception 'Storage leaked';end if;
 if jsonb_array_length(public.forum_curriculum()->'lessons')<>0 then raise exception 'Curriculum leaked';end if;
 begin perform public.forum_reply(t,'unauthorized');raise exception 'Non-member replied';exception when insufficient_privilege then null;end;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$declare t uuid:=current_setting('test.forum.topic')::uuid; p uuid;begin
 if not exists(select 1 from public.forum_topics where id=t) then raise exception 'Enrolled peer denied';end if;
 if exists(select 1 from public.forum_categories where id=current_setting('test.forum.category')::uuid) then raise exception 'Pending category leaked';end if;
 p:=public.forum_reply(t,'Helpful peer answer');
 perform set_config('test.forum.post',p::text,false);
 perform public.forum_toggle(t,'bookmark',true,null,'Reversals');
 perform public.forum_toggle(t,'subscribe',true);
 if (select reply_count from public.forum_topics where id=t)<>1 then raise exception 'Reply count wrong';end if;
 if (select count(*) from public.forum_bookmarks)<>1 then raise exception 'Bookmark failed';end if;
 if exists(select 1 from public.forum_notifications) then raise exception 'Notification leaked from another user';end if;
 if not exists(select 1 from storage.objects where name=current_setting('test.forum.path')) then raise exception 'Enrolled chart read denied';end if;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$declare t uuid:=current_setting('test.forum.topic')::uuid;c public.forum_categories;begin
 if public.forum_me()<>'admin' then raise exception 'Admin role wrong';end if;
 perform public.forum_reply(t,'Official answer',null,true);
 if (select official_count from public.forum_topics where id=t)<>1 then raise exception 'Official count wrong';end if;
 select * into c from public.forum_categories where id=current_setting('test.forum.category')::uuid;
 perform public.forum_admin_category(c.id,c.title,c.description,'active',c.access_mode,c.course_id,c.parent_id,c.sort_order,c.icon);
 perform public.forum_moderate('lock',t,null,true);
 if not exists(select 1 from public.forum_moderation_logs where target=t::text and action='lock') then raise exception 'Audit missing';end if;
end$$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$declare t uuid:=current_setting('test.forum.topic')::uuid;begin
 if (select count(*) from public.forum_notifications where topic_id=t)<>2 then raise exception 'Reply notifications missing';end if;
 if not exists(select 1 from public.forum_notifications where kind='approved') then raise exception 'Approval notification missing';end if;
 if not exists(select 1 from public.forum_categories where id=current_setting('test.forum.category')::uuid and status='active') then raise exception 'Approved category missing';end if;
 begin perform public.forum_reply(t,'locked reply');raise exception 'Locked reply allowed';exception when others then if sqlerrm<>'Topic closed' then raise;end if;end;
 perform public.forum_read_notifications();
 if exists(select 1 from public.forum_notifications where read_at is null) then raise exception 'Read state failed';end if;
end$$;
reset role;
delete from public.course_enrollments where user_id='00000000-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$begin
 if exists(select 1 from public.forum_topics where id=current_setting('test.forum.topic')::uuid) or exists(select 1 from public.forum_notifications) or exists(select 1 from storage.objects where bucket_id='forum-charts') then raise exception 'Revoked access leaked';end if;
end$$;
reset role;
\echo PASS forum PostgreSQL RLS, enrollment revocation, private attachments, moderation and notifications

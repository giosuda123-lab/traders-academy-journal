-- First installation only. Do not run together with premium-forum.sql.
-- Additive, transactional; no changes to existing course tables or records.
begin;
create schema ta_forum_private;
revoke all on schema ta_forum_private from public,anon,authenticated;
grant usage on schema ta_forum_private to authenticated;
create table public.forum_topics(
 id uuid primary key default gen_random_uuid(),
 lesson_id uuid references public.course_lessons(id) on delete set null,
 author_id uuid references auth.users(id) on delete set null, author_name text not null,
 author_role text not null, title text not null check(char_length(btrim(title)) between 5 and 180),
 body text not null check(char_length(btrim(body)) between 1 and 30000),
 kind text not null default 'question' check(kind='question'),
 video_seconds integer check(video_seconds between 0 and 86400),
 hidden boolean not null default false,locked boolean not null default false,resolved boolean not null default false,
 reply_count integer not null default 0,official_count integer not null default 0,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.forum_posts(
 id uuid primary key default gen_random_uuid(),topic_id uuid not null references public.forum_topics(id) on delete cascade,
 author_id uuid references auth.users(id) on delete set null,author_name text not null,author_role text not null,
 body text not null check(char_length(btrim(body)) between 1 and 30000),
 official boolean not null default false,hidden boolean not null default false,created_at timestamptz not null default now(),edited_at timestamptz
);
create table public.forum_attachments(
 id uuid primary key default gen_random_uuid(),topic_id uuid not null references public.forum_topics(id) on delete cascade,
 uploader_id uuid not null references auth.users(id) on delete cascade,object_path text unique not null,created_at timestamptz not null default now()
);
create table ta_forum_private.rate_events(user_id uuid not null,action text not null,at timestamptz not null default now());
alter table public.forum_topics enable row level security;
alter table public.forum_posts enable row level security;
alter table public.forum_attachments enable row level security;
alter table ta_forum_private.rate_events enable row level security;
revoke all on public.forum_topics,public.forum_posts,public.forum_attachments,ta_forum_private.rate_events from public,anon,authenticated;
grant select on public.forum_topics,public.forum_posts,public.forum_attachments to authenticated;
create index lesson_forum_topics_idx on public.forum_topics(lesson_id,updated_at desc,id);
create index lesson_forum_posts_idx on public.forum_posts(topic_id,created_at,id);
create index lesson_forum_images_idx on public.forum_attachments(topic_id);
create index lesson_forum_rate_idx on ta_forum_private.rate_events(user_id,action,at);
create function ta_forum_private.admin() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and coalesce(public.ta_is_course_admin(),false)
$$;
create function ta_forum_private.can_lesson(p_lesson uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.course_lessons l join public.course_modules m on m.id=l.module_id where l.id=p_lesson and m.course_id='price-action-preview' and (ta_forum_private.admin() or exists(select 1 from public.course_enrollments e where e.course_id=m.course_id and e.user_id=auth.uid())))
$$;
create function ta_forum_private.can_topic(p_topic uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.forum_topics t where t.id=p_topic and (not t.hidden or ta_forum_private.admin()) and ta_forum_private.can_lesson(t.lesson_id))
$$;
create function ta_forum_private.rate(p_action text,p_limit integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_action,0));
 if (select count(*) from ta_forum_private.rate_events where user_id=auth.uid() and action=p_action and at>now()-interval '1 hour')>=p_limit then raise exception 'Rate limit reached';end if;
 delete from ta_forum_private.rate_events where user_id=auth.uid() and action=p_action and at<=now()-interval '1 hour';
 insert into ta_forum_private.rate_events(user_id,action) values(auth.uid(),p_action);
end $$;
create function ta_forum_private.name() returns text language sql stable security definer set search_path='' as $$
 select coalesce(nullif(left(btrim((select display_name from public.profiles where id=auth.uid())),80),''),'წევრი')
$$;
create function ta_forum_private.role() returns text language sql stable security definer set search_path='' as $$
 select case when ta_forum_private.admin() then 'admin' else 'student' end
$$;
revoke all on all functions in schema ta_forum_private from public,anon,authenticated;
grant execute on function ta_forum_private.admin(),ta_forum_private.can_lesson(uuid),ta_forum_private.can_topic(uuid) to authenticated;
create policy lesson_forum_topic_read on public.forum_topics for select to authenticated using(ta_forum_private.can_topic(id));
create policy lesson_forum_post_read on public.forum_posts for select to authenticated using((not hidden or ta_forum_private.admin()) and ta_forum_private.can_topic(topic_id));
create policy lesson_forum_image_read on public.forum_attachments for select to authenticated using(ta_forum_private.can_topic(topic_id));
create function public.forum_me() returns text language sql stable security definer set search_path='' as $$ select ta_forum_private.role() $$;
-- Compatible with the existing inline lesson composer, but refuses non-lesson topics.
create function public.forum_create_topic(p_category uuid,p_lesson uuid,p_module uuid,p_title text,p_body text,p_kind text,p_seconds integer default null,p_context jsonb default '{}',p_poll text[] default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare tid uuid;
begin
 perform ta_forum_private.rate('topic',12);
 if p_category is not null or p_module is not null or p_kind is distinct from 'question' or p_poll is not null or not ta_forum_private.can_lesson(p_lesson) then raise exception 'Access denied' using errcode='42501';end if;
 if p_seconds is not null and exists(select 1 from public.course_lessons where id=p_lesson and duration_seconds>0 and p_seconds>duration_seconds) then raise exception 'Invalid video time';end if;
 insert into public.forum_topics(lesson_id,author_id,author_name,author_role,title,body,video_seconds) values(p_lesson,auth.uid(),ta_forum_private.name(),ta_forum_private.role(),btrim(p_title),btrim(p_body),p_seconds) returning id into tid;
 return tid;
end $$;
create function public.forum_reply(p_topic uuid,p_body text,p_parent uuid default null,p_official boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare pid uuid;
begin
 perform ta_forum_private.rate('reply',40);
 if not ta_forum_private.can_topic(p_topic) or p_parent is not null or (p_official and not ta_forum_private.admin()) then raise exception 'Access denied' using errcode='42501';end if;
 perform 1 from public.forum_topics where id=p_topic and not hidden and not locked for update;
 if not found then raise exception 'Topic closed';end if;
 insert into public.forum_posts(topic_id,author_id,author_name,author_role,body,official) values(p_topic,auth.uid(),ta_forum_private.name(),ta_forum_private.role(),btrim(p_body),p_official) returning id into pid;
 update public.forum_topics set reply_count=reply_count+1,official_count=official_count+case when p_official then 1 else 0 end,updated_at=now() where id=p_topic;
 return pid;
end $$;
create function public.forum_moderate(p_action text,p_topic uuid default null,p_post uuid default null,p_value boolean default true)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not ta_forum_private.admin() or not ta_forum_private.can_topic(p_topic) then raise exception 'Admin only' using errcode='42501';end if;
 perform 1 from public.forum_topics where id=p_topic for update;
 case p_action
 when 'lock' then update public.forum_topics set locked=p_value where id=p_topic;
 when 'resolve' then update public.forum_topics set resolved=p_value where id=p_topic;
 when 'hide_topic' then update public.forum_topics set hidden=p_value where id=p_topic;
 when 'hide_post' then
 update public.forum_posts set hidden=p_value where id=p_post and topic_id=p_topic;
 update public.forum_topics set reply_count=(select count(*) from public.forum_posts where topic_id=p_topic and not hidden),official_count=(select count(*) from public.forum_posts where topic_id=p_topic and not hidden and official) where id=p_topic;
 else raise exception 'Invalid action';end case;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('forum-charts','forum-charts',false,1048576,array['image/webp','image/jpeg','image/png']);
create function public.forum_reserve_image(p_topic uuid,p_ext text) returns text language plpgsql security definer set search_path='' as $$
declare path text;
begin
 perform ta_forum_private.rate('image',20);
 if p_ext is null or p_ext not in ('webp','jpg','png') or not ta_forum_private.can_topic(p_topic) then raise exception 'Upload denied' using errcode='42501';end if;
 perform 1 from public.forum_topics where id=p_topic and author_id=auth.uid() and not locked and not hidden for update;
 if not found then raise exception 'Upload denied' using errcode='42501';end if;
 if (select count(*) from public.forum_attachments where topic_id=p_topic)>=12 then raise exception 'Image limit';end if;
 path=p_topic::text||'/'||auth.uid()::text||'/'||gen_random_uuid()::text||'.'||p_ext;
 insert into public.forum_attachments(topic_id,uploader_id,object_path) values(p_topic,auth.uid(),path);return path;
end $$;
create policy lesson_forum_chart_read on storage.objects for select to authenticated using(bucket_id='forum-charts' and exists(select 1 from public.forum_attachments a where a.object_path=name and ta_forum_private.can_topic(a.topic_id)));
create policy lesson_forum_chart_insert on storage.objects for insert to authenticated with check(bucket_id='forum-charts' and exists(select 1 from public.forum_attachments a join public.forum_topics t on t.id=a.topic_id where a.object_path=name and a.uploader_id=auth.uid() and a.created_at>now()-interval '20 minutes' and not t.locked and not t.hidden and ta_forum_private.can_topic(a.topic_id)));
revoke all on function public.forum_me(),public.forum_create_topic(uuid,uuid,uuid,text,text,text,integer,jsonb,text[]),public.forum_reply(uuid,text,uuid,boolean),public.forum_moderate(text,uuid,uuid,boolean),public.forum_reserve_image(uuid,text) from public,anon,authenticated;
grant execute on function public.forum_me(),public.forum_create_topic(uuid,uuid,uuid,text,text,text,integer,jsonb,text[]),public.forum_reply(uuid,text,uuid,boolean),public.forum_moderate(text,uuid,uuid,boolean),public.forum_reserve_image(uuid,text) to authenticated;
commit;

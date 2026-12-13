-- Additive forum foundation. Run as project SQL administrator. No legacy table changes.
begin;
create schema if not exists ta_forum_private;
revoke all on schema ta_forum_private from public;
grant usage on schema ta_forum_private to anon,authenticated;

create table public.forum_categories(
 id uuid primary key default gen_random_uuid(), parent_id uuid references public.forum_categories(id) on delete restrict,
 slug text unique not null, title text not null check(char_length(btrim(title)) between 1 and 120),
 description text not null default '' check(char_length(description)<=2000),
 icon text not null default 'discussion' check(icon in ('discussion','book','chart','research','mind','news','group')),
 access_mode text not null default 'course' check(access_mode in ('public','authenticated','students','course','staff')),
 course_id text, status text not null default 'active' check(status in ('active','pending','archived')),
 student_created boolean not null default false, creator_id uuid references auth.users(id) on delete set null,
 sort_order integer not null default 0, created_at timestamptz not null default now(),
 check(access_mode<>'course' or course_id is not null)
);
create table public.forum_roles(
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('instructor','moderator')), created_at timestamptz not null default now()
);
create table public.forum_settings(
 singleton boolean primary key default true check(singleton), approval_required boolean not null default true,
 category_daily_limit integer not null default 2 check(category_daily_limit between 1 and 10)
);
insert into public.forum_settings default values;
create table public.forum_topics(
 id uuid primary key default gen_random_uuid(), category_id uuid references public.forum_categories(id) on delete restrict,
 lesson_id uuid references public.course_lessons(id) on delete set null,
 module_id uuid references public.course_modules(id) on delete set null,
 author_id uuid references auth.users(id) on delete set null, author_name text not null, author_role text not null,
 title text not null check(char_length(btrim(title)) between 5 and 180),
 body text not null check(char_length(btrim(body)) between 1 and 30000),
 kind text not null check(kind in ('question','discussion','chart','idea','research','journal','resource','feedback','poll')),
 video_seconds integer check(video_seconds between 0 and 86400),
 chart_context jsonb not null default '{}' check(jsonb_typeof(chart_context)='object' and octet_length(chart_context::text)<=8000),
 pinned boolean not null default false, locked boolean not null default false, hidden boolean not null default false,
 resolved boolean not null default false, reply_count integer not null default 0, official_count integer not null default 0,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(num_nonnulls(category_id,lesson_id,module_id)<=1)
);
create table public.forum_posts(
 id uuid primary key default gen_random_uuid(), topic_id uuid not null references public.forum_topics(id) on delete cascade,
 parent_id uuid references public.forum_posts(id) on delete restrict,
 author_id uuid references auth.users(id) on delete set null, author_name text not null, author_role text not null,
 body text not null check(char_length(btrim(body)) between 1 and 30000),
 official boolean not null default false, helpful boolean not null default false, hidden boolean not null default false,
 reaction_count integer not null default 0, created_at timestamptz not null default now(), edited_at timestamptz
);
create table public.forum_reactions(
 user_id uuid not null references auth.users(id) on delete cascade, post_id uuid not null references public.forum_posts(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(user_id,post_id)
);
create table public.forum_bookmarks(
 user_id uuid not null references auth.users(id) on delete cascade, topic_id uuid not null references public.forum_topics(id) on delete cascade,
 folder text not null default '' check(char_length(folder)<=80), created_at timestamptz not null default now(), primary key(user_id,topic_id)
);
create table public.forum_subscriptions(
 user_id uuid not null references auth.users(id) on delete cascade, topic_id uuid not null references public.forum_topics(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(user_id,topic_id)
);
create table public.forum_notifications(
 id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade,
 topic_id uuid references public.forum_topics(id) on delete cascade, category_id uuid references public.forum_categories(id) on delete cascade,
 kind text not null, read_at timestamptz, created_at timestamptz not null default now(),
 check(num_nonnulls(topic_id,category_id)=1)
);
create table public.forum_notification_preferences(
 user_id uuid primary key references auth.users(id) on delete cascade,
 disabled text[] not null default '{}' check(cardinality(disabled)<=4 and disabled <@ array['reply','official','approved','helpful']::text[])
);
create table public.forum_polls(
 topic_id uuid primary key references public.forum_topics(id) on delete cascade,
 options text[] not null check(cardinality(options) between 2 and 6)
);
create table public.forum_poll_votes(
 topic_id uuid not null references public.forum_polls(topic_id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 option_index integer not null check(option_index between 1 and 6),
 created_at timestamptz not null default now(), primary key(topic_id,user_id)
);
create table public.forum_reports(
 id uuid primary key default gen_random_uuid(), reporter_id uuid references auth.users(id) on delete set null,
 topic_id uuid not null references public.forum_topics(id) on delete cascade, post_id uuid references public.forum_posts(id) on delete cascade,
 reason text not null check(char_length(btrim(reason)) between 3 and 1000), status text not null default 'open' check(status in ('open','closed')),
 created_at timestamptz not null default now()
);
create table public.forum_moderation_logs(
 id bigint generated always as identity primary key, actor_id uuid references auth.users(id) on delete set null,
 action text not null, target text not null, details jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.forum_restrictions(
 user_id uuid primary key references auth.users(id) on delete cascade, until_at timestamptz not null, reason text not null
);
create table public.forum_attachments(
 id uuid primary key default gen_random_uuid(), topic_id uuid not null references public.forum_topics(id) on delete cascade,
 uploader_id uuid not null references auth.users(id) on delete cascade, object_path text unique not null, created_at timestamptz not null default now()
);
create table ta_forum_private.rate_events(user_id uuid not null, action text not null, at timestamptz not null default now());
create index forum_rate_idx on ta_forum_private.rate_events(user_id,action,at);
create index forum_category_parent on public.forum_categories(parent_id,sort_order);
create index forum_topic_recent on public.forum_topics(pinned desc,updated_at desc,id);
create index forum_topic_category on public.forum_topics(category_id,updated_at desc);
create index forum_topic_lesson on public.forum_topics(lesson_id,updated_at desc);
create index forum_topic_module on public.forum_topics(module_id,updated_at desc);
create index forum_topic_author on public.forum_topics(author_id,updated_at desc);
create index forum_topic_fts on public.forum_topics using gin(to_tsvector('simple',title||' '||body));
create index forum_post_topic on public.forum_posts(topic_id,created_at,id);
create index forum_post_author on public.forum_posts(author_id,topic_id);
create index forum_post_fts on public.forum_posts using gin(to_tsvector('simple',body));
create index forum_notifications_user on public.forum_notifications(user_id,read_at,created_at desc);
create index forum_subscriptions_topic on public.forum_subscriptions(topic_id);
create index forum_attachment_topic on public.forum_attachments(topic_id);
create index forum_reports_status on public.forum_reports(status,created_at);

-- SECURITY DEFINER helpers only return authorization decisions; no arbitrary user parameter.
create function ta_forum_private.role() returns text language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then 'guest'
 when public.ta_is_course_admin() then 'admin'
 else coalesce((select role from public.forum_roles where user_id=auth.uid()),'student') end
$$;
create function ta_forum_private.staff() returns boolean language sql stable security definer set search_path='' as $$
 select ta_forum_private.role() in ('admin','instructor','moderator')
$$;
create function ta_forum_private.can_course(p_course text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (ta_forum_private.staff() or exists(select 1 from public.course_enrollments where user_id=auth.uid() and course_id=p_course))
$$;
create function ta_forum_private.can_category(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 with recursive chain as (
 select id,parent_id,status,access_mode,course_id,1 as depth from public.forum_categories where id=p_id
 union all select c.id,c.parent_id,c.status,c.access_mode,c.course_id,ch.depth+1 from public.forum_categories c join chain ch on c.id=ch.parent_id where ch.depth<32
 )
 select exists(select 1 from chain where parent_id is null) and not exists(
 select 1 from chain where (status<>'active' and not ta_forum_private.staff())
 or not(case access_mode when 'public' then true when 'authenticated' then auth.uid() is not null
 when 'students' then auth.uid() is not null and (ta_forum_private.staff() or exists(select 1 from public.course_enrollments where user_id=auth.uid()))
 when 'course' then ta_forum_private.can_course(course_id) when 'staff' then ta_forum_private.staff() else false end))
$$;
create function ta_forum_private.can_location(c uuid,l uuid,m uuid) returns boolean language sql stable security definer set search_path='' as $$
 select case when c is not null then ta_forum_private.can_category(c)
 when l is not null then exists(select 1 from public.course_lessons cl join public.course_modules cm on cm.id=cl.module_id where cl.id=l and ta_forum_private.can_course(cm.course_id))
 when m is not null then exists(select 1 from public.course_modules cm where cm.id=m and ta_forum_private.can_course(cm.course_id))
 else false end
$$;
create function ta_forum_private.can_topic(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.forum_topics t where t.id=p_id and (not t.hidden or ta_forum_private.staff()) and ta_forum_private.can_location(t.category_id,t.lesson_id,t.module_id))
$$;
create function ta_forum_private.can_post(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.forum_posts p where p.id=p_id and (not p.hidden or ta_forum_private.staff()) and ta_forum_private.can_topic(p.topic_id))
$$;
create function ta_forum_private.writer() returns void language plpgsql security definer set search_path='' as $$
 begin if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if exists(select 1 from public.forum_restrictions where user_id=auth.uid() and until_at>now()) then raise exception 'Forum posting restricted' using errcode='42501';end if; end
$$;
create function ta_forum_private.rate(p_action text,p_limit integer,p_window interval) returns void language plpgsql security definer set search_path='' as $$
 begin perform ta_forum_private.writer();perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_action,0));
 delete from ta_forum_private.rate_events where user_id=auth.uid() and action=p_action and at<now()-p_window;
 if (select count(*) from ta_forum_private.rate_events where user_id=auth.uid() and action=p_action and at>=now()-p_window)>=p_limit then raise exception 'Rate limit reached'; end if;
 insert into ta_forum_private.rate_events(user_id,action) values(auth.uid(),p_action);end
$$;
create function ta_forum_private.name() returns text language sql stable security definer set search_path='' as $$
 select coalesce(nullif(left(btrim((select display_name from public.profiles where id=auth.uid())),80),''),'წევრი')
$$;
create function ta_forum_private.audit(p_action text,p_target text,p_details jsonb default '{}') returns void language sql security definer set search_path='' as $$
 insert into public.forum_moderation_logs(actor_id,action,target,details) values(auth.uid(),p_action,p_target,p_details)
$$;
create function ta_forum_private.recount(p_topic uuid) returns void language sql security definer set search_path='' as $$
 update public.forum_topics set reply_count=(select count(*) from public.forum_posts where topic_id=p_topic and not hidden),
 official_count=(select count(*) from public.forum_posts where topic_id=p_topic and not hidden and official),
 updated_at=greatest(created_at,coalesce((select max(created_at) from public.forum_posts where topic_id=p_topic and not hidden),created_at))
 where id=p_topic
$$;
revoke all on all functions in schema ta_forum_private from public,anon,authenticated;
grant execute on function ta_forum_private.role(),ta_forum_private.staff(),ta_forum_private.can_course(text),ta_forum_private.can_category(uuid),ta_forum_private.can_location(uuid,uuid,uuid),ta_forum_private.can_topic(uuid),ta_forum_private.can_post(uuid) to anon,authenticated;

-- All writes go through guarded RPCs. No direct table write grants.
do $$ declare t text; begin
 foreach t in array array['forum_categories','forum_roles','forum_settings','forum_topics','forum_posts','forum_reactions','forum_bookmarks','forum_subscriptions','forum_notifications','forum_notification_preferences','forum_polls','forum_poll_votes','forum_reports','forum_moderation_logs','forum_restrictions','forum_attachments'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 end loop; end $$;
grant select on public.forum_categories,public.forum_topics,public.forum_posts to anon;
create policy category_read on public.forum_categories for select using (ta_forum_private.can_category(id) or (creator_id=auth.uid() and status='pending'));
create policy role_read on public.forum_roles for select to authenticated using (user_id=auth.uid() or ta_forum_private.role()='admin');
create policy settings_read on public.forum_settings for select to authenticated using (true);
create policy topic_read on public.forum_topics for select using (ta_forum_private.can_topic(id));
create policy post_read on public.forum_posts for select using (ta_forum_private.can_post(id));
create policy reaction_read on public.forum_reactions for select to authenticated using(user_id=auth.uid() and ta_forum_private.can_post(post_id));
create policy bookmark_read on public.forum_bookmarks for select to authenticated using(user_id=auth.uid() and ta_forum_private.can_topic(topic_id));
create policy subscription_read on public.forum_subscriptions for select to authenticated using(user_id=auth.uid() and ta_forum_private.can_topic(topic_id));
create policy notification_read on public.forum_notifications for select to authenticated using(user_id=auth.uid() and ((topic_id is not null and ta_forum_private.can_topic(topic_id)) or (category_id is not null and ta_forum_private.can_category(category_id))));
create policy pref_read on public.forum_notification_preferences for select to authenticated using(user_id=auth.uid());
create policy poll_read on public.forum_polls for select to authenticated using(ta_forum_private.can_topic(topic_id));
create policy poll_vote_read on public.forum_poll_votes for select to authenticated using(user_id=auth.uid() and ta_forum_private.can_topic(topic_id));
create policy reports_read on public.forum_reports for select to authenticated using(ta_forum_private.staff() or (reporter_id=auth.uid() and ta_forum_private.can_topic(topic_id)));
create policy audit_read on public.forum_moderation_logs for select to authenticated using(ta_forum_private.role()='admin');
create policy restrictions_read on public.forum_restrictions for select to authenticated using(user_id=auth.uid() or ta_forum_private.role()='admin');
create policy attachment_read on public.forum_attachments for select to authenticated using(ta_forum_private.can_topic(topic_id));
 
create function public.forum_me() returns text language sql stable security invoker set search_path='' as $$ select ta_forum_private.role() $$;
create function public.forum_curriculum() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('modules',coalesce((select jsonb_agg(jsonb_build_object('id',id,'course_id',course_id,'title',title,'sort_order',sort_order) order by sort_order,id) from public.course_modules where ta_forum_private.can_course(course_id)),'[]'::jsonb),'lessons',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'module_id',l.module_id,'title',l.title,'duration_seconds',l.duration_seconds,'sort_order',l.sort_order) order by l.sort_order,l.id) from public.course_lessons l join public.course_modules m on m.id=l.module_id where ta_forum_private.can_course(m.course_id)),'[]'::jsonb))
$$;
create function public.forum_create_topic(p_category uuid,p_lesson uuid,p_module uuid,p_title text,p_body text,p_kind text,p_seconds integer default null,p_context jsonb default '{}',p_poll text[] default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare tid uuid;
begin
 perform ta_forum_private.rate('topic',12,interval '1 hour');
 if num_nonnulls(p_category,p_lesson,p_module)<>1 or not ta_forum_private.can_location(p_category,p_lesson,p_module)
 or (p_category is not null and not exists(select 1 from public.forum_categories where id=p_category and status='active')) then raise exception 'Forum access denied' using errcode='42501';end if;
 if p_seconds is not null and (p_lesson is null or exists(select 1 from public.course_lessons where id=p_lesson and duration_seconds>0 and p_seconds>duration_seconds)) then raise exception 'Invalid video time';end if;
 if p_category is not null and exists(select 1 from public.forum_categories where id=p_category and (slug='official' or slug like 'official-%')) and not ta_forum_private.staff() then raise exception 'Staff only';end if;
 if p_kind='poll' then
 if p_poll is null or cardinality(p_poll) not between 2 and 6 or exists(select 1 from unnest(p_poll) as x where x is null or char_length(btrim(x)) not between 1 and 160) or (select count(distinct lower(btrim(x))) from unnest(p_poll) x)<>cardinality(p_poll) then raise exception 'Poll requires 2–6 distinct options';end if;
 elsif p_poll is not null then raise exception 'Invalid poll';end if;
 insert into public.forum_topics(category_id,lesson_id,module_id,author_id,author_name,author_role,title,body,kind,video_seconds,chart_context)
 values(p_category,p_lesson,p_module,auth.uid(),ta_forum_private.name(),ta_forum_private.role(),btrim(p_title),btrim(p_body),p_kind,p_seconds,coalesce(p_context,'{}')) returning id into tid;
 if p_kind='poll' then insert into public.forum_polls(topic_id,options) values(tid,p_poll);end if;
 return tid;
end $$;
create function public.forum_reply(p_topic uuid,p_body text,p_parent uuid default null,p_official boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare pid uuid; own uuid; reply_to uuid;
begin
 perform ta_forum_private.rate('reply',40,interval '1 hour');
 if not ta_forum_private.can_topic(p_topic) then raise exception 'Access denied' using errcode='42501';end if;
 select author_id into own from public.forum_topics where id=p_topic and not hidden and not locked for update;
 if not found then raise exception 'Topic closed';end if;
 if p_official and ta_forum_private.role() not in ('admin','instructor') then raise exception 'Staff answer required' using errcode='42501';end if;
 if p_parent is not null then
 select author_id into reply_to from public.forum_posts where id=p_parent and topic_id=p_topic and not hidden;
 if not found then raise exception 'Invalid reply parent';end if;end if;
 insert into public.forum_posts(topic_id,parent_id,author_id,author_name,author_role,body,official)
 values(p_topic,p_parent,auth.uid(),ta_forum_private.name(),ta_forum_private.role(),btrim(p_body),p_official) returning id into pid;
 perform ta_forum_private.recount(p_topic);
 insert into public.forum_notifications(user_id,topic_id,kind)
 select distinct u,p_topic,case when p_official then 'official' else 'reply' end
 from (select own as u union select reply_to union select user_id from public.forum_subscriptions where topic_id=p_topic) recipients where u is not null and u<>auth.uid();
 return pid;
end $$;
create function public.forum_edit(p_topic uuid,p_post uuid,p_body text,p_title text default null) returns void language plpgsql security definer set search_path='' as $$
begin
 perform ta_forum_private.rate('edit',30,interval '1 hour');
 if not ta_forum_private.can_topic(p_topic) or exists(select 1 from public.forum_topics where id=p_topic and (locked or hidden)) then raise exception 'Access denied';end if;
 if p_post is null then update public.forum_topics set body=btrim(p_body),title=coalesce(btrim(p_title),title) where id=p_topic and author_id=auth.uid();
 else update public.forum_posts set body=btrim(p_body),edited_at=now() where id=p_post and topic_id=p_topic and author_id=auth.uid() and not hidden;end if;
 if not found then raise exception 'Author only';end if;
end $$;
create function public.forum_toggle(p_topic uuid,p_action text,p_enabled boolean,p_post uuid default null,p_folder text default '') returns void language plpgsql security definer set search_path='' as $$
begin
 perform ta_forum_private.rate('toggle',180,interval '1 hour');
 if not ta_forum_private.can_topic(p_topic) then raise exception 'Access denied';end if;
 if p_action='bookmark' then
 if p_enabled then insert into public.forum_bookmarks(user_id,topic_id,folder) values(auth.uid(),p_topic,left(coalesce(p_folder,''),80)) on conflict(user_id,topic_id) do update set folder=excluded.folder;
 else delete from public.forum_bookmarks where user_id=auth.uid() and topic_id=p_topic;end if;
 elsif p_action='subscribe' then
 if p_enabled then if (select count(*) from public.forum_subscriptions where user_id=auth.uid())>=500 then raise exception 'Subscription limit';end if;
 insert into public.forum_subscriptions(user_id,topic_id) values(auth.uid(),p_topic) on conflict do nothing;
 else delete from public.forum_subscriptions where user_id=auth.uid() and topic_id=p_topic;end if;
 elsif p_action='like' then
 perform 1 from public.forum_posts where id=p_post and topic_id=p_topic and not hidden and author_id is distinct from auth.uid() for update;
 if not found then raise exception 'Invalid post';end if;
 if p_enabled then insert into public.forum_reactions(user_id,post_id) values(auth.uid(),p_post) on conflict do nothing;
 else delete from public.forum_reactions where user_id=auth.uid() and post_id=p_post;end if;
 update public.forum_posts set reaction_count=(select count(*) from public.forum_reactions where post_id=p_post) where id=p_post;
 else raise exception 'Invalid action';end if;
end $$;
create function public.forum_report(p_topic uuid,p_post uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
begin perform ta_forum_private.rate('report',10,interval '1 hour');
 if not ta_forum_private.can_topic(p_topic) or (p_post is not null and not exists(select 1 from public.forum_posts where id=p_post and topic_id=p_topic and not hidden)) then raise exception 'Access denied';end if;
 insert into public.forum_reports(reporter_id,topic_id,post_id,reason) values(auth.uid(),p_topic,p_post,btrim(p_reason));end $$;
create function public.forum_read_notifications() returns void language sql security definer set search_path='' as $$
 update public.forum_notifications set read_at=now() where user_id=auth.uid() and read_at is null
$$;

create function public.forum_notification_settings(p_disabled text[]) returns void language plpgsql security definer set search_path='' as $$
begin if auth.uid() is null then raise exception 'Authentication required';end if;
 insert into public.forum_notification_preferences(user_id,disabled) values(auth.uid(),coalesce(p_disabled,'{}')) on conflict(user_id) do update set disabled=excluded.disabled;
end $$;
create function ta_forum_private.notification_preference() returns trigger language plpgsql security definer set search_path='' as $$
begin if exists(select 1 from public.forum_notification_preferences where user_id=new.user_id and new.kind=any(disabled)) then return null;end if;return new;end $$;
revoke all on function ta_forum_private.notification_preference() from public,anon,authenticated;
create trigger forum_notification_preferences_before_insert before insert on public.forum_notifications for each row execute function ta_forum_private.notification_preference();
create function public.forum_poll_results(p_topic uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare opts text[];
begin if not ta_forum_private.can_topic(p_topic) then raise exception 'Access denied' using errcode='42501';end if;
 select options into opts from public.forum_polls where topic_id=p_topic;if not found then return null;end if;
 return jsonb_build_object('options',to_jsonb(opts),'counts',(select jsonb_agg((select count(*) from public.forum_poll_votes v where v.topic_id=p_topic and v.option_index=i) order by i) from generate_subscripts(opts,1) i),'mine',(select option_index from public.forum_poll_votes where topic_id=p_topic and user_id=auth.uid()));
end $$;
create function public.forum_vote(p_topic uuid,p_option integer) returns void language plpgsql security definer set search_path='' as $$
begin perform ta_forum_private.rate('vote',60,interval '1 hour');
 if not ta_forum_private.can_topic(p_topic) or not exists(select 1 from public.forum_topics t join public.forum_polls p on p.topic_id=t.id where t.id=p_topic and not t.locked and not t.hidden and p_option between 1 and cardinality(p.options)) then raise exception 'Voting unavailable';end if;
 insert into public.forum_poll_votes(topic_id,user_id,option_index) values(p_topic,auth.uid(),p_option) on conflict(topic_id,user_id) do update set option_index=excluded.option_index;
end $$;

create function public.forum_category_request(p_parent uuid,p_title text,p_description text,p_icon text) returns uuid language plpgsql security definer set search_path='' as $$
declare cid uuid; cfg public.forum_settings; parent public.forum_categories;
begin select * into cfg from public.forum_settings where singleton;
 perform ta_forum_private.rate('category',cfg.category_daily_limit,interval '1 day');
 select * into parent from public.forum_categories where id=p_parent and status='active';
 if not found or not ta_forum_private.can_category(p_parent) or not ta_forum_private.can_course('price-action-preview') or parent.slug='official' or parent.slug like 'official-%' then raise exception 'Access denied';end if;
 insert into public.forum_categories(parent_id,slug,title,description,icon,access_mode,course_id,status,student_created,creator_id)
 values(p_parent,'student-'||gen_random_uuid()::text,btrim(p_title),coalesce(p_description,''),p_icon,'course','price-action-preview',case when cfg.approval_required then 'pending' else 'active' end,true,auth.uid()) returning id into cid;return cid;
end $$;
create function public.forum_moderate(p_action text,p_topic uuid default null,p_post uuid default null,p_value boolean default true) returns void language plpgsql security definer set search_path='' as $$
declare own uuid;
begin perform ta_forum_private.writer();
 if not ta_forum_private.can_topic(p_topic) then raise exception 'Access denied';end if;
 select author_id into own from public.forum_topics where id=p_topic for update;
 if p_action in ('resolve','helpful') then
 if own is distinct from auth.uid() and not ta_forum_private.staff() then raise exception 'Author or staff only';end if;
 elsif not ta_forum_private.staff() then raise exception 'Staff only';end if;
 case p_action
 when 'resolve' then update public.forum_topics set resolved=p_value where id=p_topic;
 when 'pin' then update public.forum_topics set pinned=p_value where id=p_topic;
 when 'lock' then update public.forum_topics set locked=p_value where id=p_topic;
 when 'hide_topic' then update public.forum_topics set hidden=p_value where id=p_topic;
 when 'hide_post' then update public.forum_posts set hidden=p_value where id=p_post and topic_id=p_topic;perform ta_forum_private.recount(p_topic);
 when 'helpful' then
 if not exists(select 1 from public.forum_posts where id=p_post and topic_id=p_topic and not hidden) then raise exception 'Invalid answer';end if;
 if p_value and exists(select 1 from public.forum_posts where id=p_post and author_id=auth.uid()) then raise exception 'Self-awards are not allowed';end if;
 if p_value then update public.forum_posts set helpful=false where topic_id=p_topic;end if;
 update public.forum_posts set helpful=p_value where id=p_post and topic_id=p_topic;
 if p_value then insert into public.forum_notifications(user_id,topic_id,kind) select author_id,p_topic,'helpful' from public.forum_posts where id=p_post and author_id is not null and author_id<>auth.uid();end if;
 when 'official' then
 if ta_forum_private.role() not in ('admin','instructor') then raise exception 'Instructor only';end if;
 update public.forum_posts set official=p_value where id=p_post and topic_id=p_topic and author_id=auth.uid() and not hidden;
 if not found then raise exception 'Official answer must be your own';end if;perform ta_forum_private.recount(p_topic);
 else raise exception 'Unknown moderation action';end case;
 if ta_forum_private.staff() then perform ta_forum_private.audit(p_action,coalesce(p_post,p_topic)::text,jsonb_build_object('value',p_value));end if;
end $$;
create function public.forum_admin_category(p_id uuid,p_title text,p_description text,p_status text,p_access text,p_course text,p_parent uuid,p_order integer,p_icon text default 'discussion') returns uuid language plpgsql security definer set search_path='' as $$
declare cid uuid; prev text; owner_id uuid;
begin
 if ta_forum_private.role()<>'admin' then raise exception 'Admin only' using errcode='42501';end if;
 perform pg_advisory_xact_lock(847263);
 if p_parent is not null and (p_parent=p_id or exists(with recursive ancestors as(select id,parent_id from public.forum_categories where id=p_parent union select c.id,c.parent_id from public.forum_categories c join ancestors a on c.id=a.parent_id) select 1 from ancestors where id=p_id)) then raise exception 'Category cycle';end if;
 if p_id is null then insert into public.forum_categories(parent_id,slug,title,description,status,access_mode,course_id,sort_order,icon,creator_id) values(p_parent,'custom-'||gen_random_uuid()::text,btrim(p_title),coalesce(p_description,''),p_status,p_access,p_course,p_order,p_icon,auth.uid()) returning id into cid;
 else select status,creator_id into prev,owner_id from public.forum_categories where id=p_id; if not found then raise exception 'Category not found';end if;
 update public.forum_categories set parent_id=p_parent,title=btrim(p_title),description=coalesce(p_description,''),status=p_status,access_mode=p_access,course_id=p_course,sort_order=p_order,icon=p_icon where id=p_id returning id into cid;
 if prev='pending' and p_status='active' and owner_id is not null then insert into public.forum_notifications(user_id,category_id,kind) values(owner_id,cid,'approved');end if;
 end if;perform ta_forum_private.audit('category',cid::text,jsonb_build_object('status',p_status,'access',p_access));return cid;
end $$;
create function public.forum_admin_settings(p_approval boolean,p_limit integer) returns void language plpgsql security definer set search_path='' as $$
begin if ta_forum_private.role()<>'admin' then raise exception 'Admin only';end if;
 update public.forum_settings set approval_required=p_approval,category_daily_limit=p_limit where singleton;
 perform ta_forum_private.audit('settings','forum');end $$;
create function public.forum_admin_user(p_user uuid,p_role text,p_until timestamptz default null,p_reason text default '') returns void language plpgsql security definer set search_path='' as $$
begin if ta_forum_private.role()<>'admin' then raise exception 'Admin only';end if;
 if p_role='student' then delete from public.forum_roles where user_id=p_user;else insert into public.forum_roles(user_id,role) values(p_user,p_role) on conflict(user_id) do update set role=excluded.role;end if;
 if p_until is null then delete from public.forum_restrictions where user_id=p_user;else insert into public.forum_restrictions(user_id,until_at,reason) values(p_user,p_until,left(coalesce(p_reason,''),1000)) on conflict(user_id) do update set until_at=excluded.until_at,reason=excluded.reason;end if;
 perform ta_forum_private.audit('user',p_user::text,jsonb_build_object('role',p_role,'until',p_until));end $$;
create function public.forum_admin_report(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin if not ta_forum_private.staff() then raise exception 'Staff only';end if;update public.forum_reports set status='closed' where id=p_id;perform ta_forum_private.audit('close_report',p_id::text);end $$;
create function public.forum_move_topic(p_topic uuid,p_category uuid) returns void language plpgsql security definer set search_path='' as $$
begin if ta_forum_private.role()<>'admin' or not ta_forum_private.can_topic(p_topic) or not ta_forum_private.can_category(p_category) then raise exception 'Admin only';end if;
 -- Refuse moving protected conversations across access boundaries; same category/course policy only.
 if not exists(select 1 from public.forum_topics t join public.forum_categories a on a.id=t.category_id join public.forum_categories b on b.id=p_category where t.id=p_topic and a.parent_id is not distinct from b.parent_id and a.access_mode=b.access_mode and a.course_id is not distinct from b.course_id and b.status='active') then raise exception 'Move requires matching category access and parent';end if;
 update public.forum_topics set category_id=p_category where id=p_topic;perform ta_forum_private.audit('move_topic',p_topic::text,jsonb_build_object('category',p_category));end $$;

-- Read-only search uses caller RLS, including comment hits. Bounded page size.
create function public.forum_list(p_view text default 'latest',p_category uuid default null,p_lesson uuid default null,p_module uuid default null,p_query text default '',p_page integer default 0,p_kind text default '',p_instrument text default '',p_frame text default '',p_from date default null,p_author uuid default null)
returns setof public.forum_topics language sql stable security invoker set search_path='' as $$
 select t.* from public.forum_topics t where
 (not t.hidden or p_view='moderation') and
 (p_category is null or t.category_id=p_category or t.category_id in(select id from public.forum_categories where parent_id=p_category)) and
 (p_lesson is null or t.lesson_id=p_lesson) and (p_module is null or t.module_id=p_module or t.lesson_id in(select id from public.course_lessons where module_id=p_module))
 and (p_kind='' or t.kind=p_kind) and (p_instrument='' or lower(t.chart_context->>'instrument')=lower(p_instrument))
 and (p_frame='' or t.chart_context->>'timeframe'=p_frame) and (p_from is null or t.created_at>=p_from::timestamptz) and (p_author is null or t.author_id=p_author)
 and (case p_view when 'unanswered' then t.kind='question' and t.reply_count=0 when 'awaiting' then t.kind='question' and t.official_count=0 and not t.resolved
 when 'resolved' then t.resolved when 'mine' then t.author_id=auth.uid() when 'replied' then exists(select 1 from public.forum_posts p where p.topic_id=t.id and p.author_id=auth.uid() and not p.hidden)
 when 'saved' then exists(select 1 from public.forum_bookmarks b where b.topic_id=t.id and b.user_id=auth.uid())
 when 'following' then exists(select 1 from public.forum_subscriptions s where s.topic_id=t.id and s.user_id=auth.uid())
 when 'lessons' then t.lesson_id is not null or t.module_id is not null when 'moderation' then ta_forum_private.staff() else true end)
 and (btrim(p_query)='' or to_tsvector('simple',t.title||' '||t.body) @@ websearch_to_tsquery('simple',left(p_query,200))
 or lower(t.author_name) like '%'||lower(left(p_query,200))||'%' or exists(select 1 from public.forum_posts p where p.topic_id=t.id and not p.hidden and (to_tsvector('simple',p.body) @@ websearch_to_tsquery('simple',left(p_query,200)) or lower(p.author_name) like '%'||lower(left(p_query,200))||'%'))
 or exists(select 1 from public.forum_categories c where c.id=t.category_id and lower(c.title) like '%'||lower(left(p_query,200))||'%')
 or exists(select 1 from public.course_lessons l where l.id=t.lesson_id and lower(l.title) like '%'||lower(left(p_query,200))||'%') or exists(select 1 from public.course_modules m where m.id=t.module_id and lower(m.title) like '%'||lower(left(p_query,200))||'%'))
 order by t.pinned desc,case when p_view='popular' then t.reply_count else 0 end desc,t.updated_at desc,t.id desc limit 20 offset greatest(0,least(p_page,500))*20
$$;
-- Guests use a separate minimal query to avoid permissions on private tables in forum_list.
create function public.forum_public_list(p_query text default '',p_page integer default 0,p_category uuid default null) returns setof public.forum_topics language sql stable security invoker set search_path='' as $$
 select t.* from public.forum_topics t where not hidden and (p_category is null or t.category_id=p_category or t.category_id in(select id from public.forum_categories where parent_id=p_category)) and (btrim(p_query)='' or to_tsvector('simple',title||' '||body) @@ websearch_to_tsquery('simple',left(p_query,200))) order by pinned desc,updated_at desc,id desc limit 20 offset greatest(0,least(p_page,500))*20
$$;

-- Image-only private bucket; uploads require one-time reservation per topic. No public URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('forum-charts','forum-charts',false,1048576,array['image/webp','image/jpeg','image/png'])
on conflict(id) do nothing;
create function public.forum_reserve_image(p_topic uuid,p_ext text) returns text language plpgsql security definer set search_path='' as $$
declare path text;
begin perform ta_forum_private.rate('image',20,interval '1 hour');
 if p_ext not in ('webp','jpg','png') or not ta_forum_private.can_topic(p_topic) or not exists(select 1 from public.forum_topics where id=p_topic and author_id=auth.uid() and not locked and not hidden) then raise exception 'Upload denied';end if;
 perform 1 from public.forum_topics where id=p_topic for update;
 if (select count(*) from public.forum_attachments where topic_id=p_topic)>=12 then raise exception 'Image limit';end if;
 path=p_topic::text||'/'||auth.uid()::text||'/'||gen_random_uuid()::text||'.'||p_ext;
 insert into public.forum_attachments(topic_id,uploader_id,object_path) values(p_topic,auth.uid(),path);return path;
end $$;
create policy forum_chart_read on storage.objects for select to authenticated using(bucket_id='forum-charts' and exists(select 1 from public.forum_attachments a where a.object_path=name and ta_forum_private.can_topic(a.topic_id)));
create policy forum_chart_insert on storage.objects for insert to authenticated with check(bucket_id='forum-charts' and exists(select 1 from public.forum_attachments a join public.forum_topics t on t.id=a.topic_id where a.object_path=name and a.uploader_id=auth.uid() and a.created_at>now()-interval '20 minutes' and not t.locked and not t.hidden and ta_forum_private.can_topic(a.topic_id)));

-- No default public EXECUTE. Grant explicitly.
do $$ declare f record;begin
 for f in select p.oid::regprocedure as sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'forum\_%' escape '\' loop
 execute format('revoke all on function %s from public,anon,authenticated',f.sig);
 execute format('grant execute on function %s to authenticated',f.sig);
 if f.proname in ('forum_public_list','forum_me','forum_poll_results') then execute format('grant execute on function %s to anon',f.sig);end if;
 end loop;end $$;

-- Notification INSERT events only; caller-side subscription is filtered to its own user ID.
do $$ begin if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='forum_notifications') then alter publication supabase_realtime add table public.forum_notifications;end if;end $$;

-- Seed taxonomy; course-protected by default, never auto-publish private content.
insert into public.forum_categories(slug,title,icon,course_id,sort_order) values
('official','ოფიციალური ინფორმაცია','news','price-action-preview',10),
('price-action','Price Action','chart','price-action-preview',20),
('strategies','სავაჭრო სტრატეგიები','chart','price-action-preview',30),
('markets','ყოველდღიური ბაზრის განხილვა','chart','price-action-preview',40),
('research','პრაქტიკა და კვლევა','research','price-action-preview',50),
('psychology','სავაჭრო ფსიქოლოგია','mind','price-action-preview',60),
('general','ზოგადი დისკუსიები','discussion','price-action-preview',70),
('students','სტუდენტების განყოფილებები','group','price-action-preview',80);
insert into public.forum_categories(parent_id,slug,title,icon,course_id,sort_order)
select c.id,c.slug||'-'||lpad(x.ord::text,2,'0'),x.title,c.icon,c.course_id,x.ord::integer
from public.forum_categories c cross join lateral unnest(case c.slug
when 'official' then array['ადმინისტრაციის განცხადებები','სიახლეები და განახლებები','ფორუმის წესები','ხშირად დასმული კითხვები']
when 'price-action' then array['Market Cycle','Trends','Trading Ranges','Breakouts','Pullbacks','Reversals','Major Trend Reversal','Trend From Open','Opening Reversal','Failed Breakouts','Climax','Wedges','Triangles','High 1 / High 2','Low 1 / Low 2','Always In','Measured Moves','Support & Resistance','Signal Bars და Entry Bars']
when 'strategies' then array['Swing Trading','Scalping','Day Trading','Opening Swing Setups','სავაჭრო სისტემები','პოზიციის მენეჯმენტი','Stop Loss და Take Profit','Actual Risk და Initial Risk','Scaling In და Scaling Out','რისკის მენეჯმენტი']
when 'markets' then array['S&P 500 — ES / MES','Nasdaq — NQ / MNQ','ოქრო','Forex','DAX','კრიპტოვალუტები','ყოველდღიური გრაფიკების ანალიზი','სავაჭრო დღის შეჯამება']
when 'research' then array['Bar Replay','Backtesting','სტატისტიკური კვლევები','სავაჭრო ჰიპოთეზები','სავაჭრო ჟურნალები','ჩემი სავაჭრო შედეგები','საუკეთესო და წარუმატებელი ვაჭრობები']
when 'psychology' then array['დისციპლინა','ემოციების მართვა','წაგებების მენეჯმენტი','Overtrading','FOMO','თავდაჯერებულობა','პროფესიონალური თრეიდერის განვითარება']
when 'general' then array['თავისუფალი საუბარი','წევრების გაცნობა','Prop Firms','ბროკერები','სავაჭრო პლატფორმები','სასარგებლო რესურსები','ტექნიკური დახმარება','საიტის გაუმჯობესების იდეები']
else array[]::text[] end) with ordinality x(title,ord)
where c.parent_id is null;
commit;

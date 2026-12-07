-- Opening Swing Setups | run in Supabase SQL Editor before deploying site.
-- Existing trading, course and notebook tables remain unchanged.
-- Uses the existing ta_is_course_admin() and course_enrollments access policies.
create table if not exists public.swing_presentations (
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(title) between 1 and 180),
 owner_id uuid not null references auth.users(id),
 source_path text not null,
 pdf_path text,
 slide_count integer not null default 0 check(slide_count between 0 and 250),
 created_at timestamptz not null default now()
);
create table if not exists public.swing_slides (
 id uuid primary key default gen_random_uuid(),
 presentation_id uuid not null references public.swing_presentations(id) on delete cascade,
 slide_index integer not null check(slide_index between 1 and 250),
 purpose text not null default 'skip'
   check(purpose in ('instruction','week','blank','answer','skip')),
 image_path text not null,
 width integer not null check(width between 200 and 10000),
 height integer not null check(height between 200 and 10000),
 unique(presentation_id,slide_index),
 unique(id,presentation_id)
);
create table if not exists public.swing_exercises (
 id uuid primary key default gen_random_uuid(),
 presentation_id uuid not null references public.swing_presentations(id) on delete cascade,
 blank_slide_id uuid not null,
 answer_slide_id uuid not null,
 title text not null check(length(title) between 1 and 180),
 week_label text not null default '' check(length(week_label)<=120),
 exercise_date date,
 instrument text not null default '' check(length(instrument)<=70),
 timeframe text not null default '' check(length(timeframe)<=40),
 calibration jsonb not null default '{}'::jsonb,
 published boolean not null default false,
 sort_order integer not null default 0,
 created_at timestamptz not null default now(),
 constraint slides_are_distinct check(blank_slide_id<>answer_slide_id),
 constraint blank_slide_same_presentation foreign key(blank_slide_id,presentation_id)
  references public.swing_slides(id,presentation_id),
 constraint answer_slide_same_presentation foreign key(answer_slide_id,presentation_id)
  references public.swing_slides(id,presentation_id),
 constraint valid_calibration check(
  calibration='{}'::jsonb or
  (jsonb_typeof(calibration)='object' and
   calibration ?& array['y1','y2','price1','price2'])
 )
);
create index if not exists swing_exercises_published_idx on public.swing_exercises(published,sort_order,created_at);
create table if not exists public.swing_attempts (
 user_id uuid not null references auth.users(id) on delete cascade,
 exercise_id uuid not null references public.swing_exercises(id) on delete cascade,
 objects jsonb not null default '[]'::jsonb check(
  jsonb_typeof(objects)='array' and pg_column_size(objects)<=500000
 ),
 updated_at timestamptz not null default now(),
 primary key(user_id,exercise_id)
);
create index if not exists swing_attempts_user_time_idx on public.swing_attempts(user_id,updated_at desc);
alter table public.swing_presentations enable row level security;
alter table public.swing_slides enable row level security;
alter table public.swing_exercises enable row level security;
alter table public.swing_attempts enable row level security;
revoke all on public.swing_presentations,public.swing_slides,public.swing_exercises,public.swing_attempts from anon;
grant select,insert,update,delete on public.swing_presentations,public.swing_slides,public.swing_exercises,public.swing_attempts to authenticated;
-- The course identifier is the already deployed Learning Terminal course.
create or replace function public.ta_can_read_swing_exercises()
returns boolean language sql stable security definer set search_path=''
as $$
 select (select auth.uid()) is not null
 and ( (select public.ta_is_course_admin())
 or exists(select 1 from public.course_enrollments e
           where e.user_id=(select auth.uid()) and e.course_id='price-action-preview') )
$$;
revoke all on function public.ta_can_read_swing_exercises() from public,anon;
grant execute on function public.ta_can_read_swing_exercises() to authenticated;
drop policy if exists "Admin manages swing presentations" on public.swing_presentations;
create policy "Admin manages swing presentations" on public.swing_presentations for all to authenticated
 using ((select public.ta_is_course_admin())) with check ((select public.ta_is_course_admin()));
drop policy if exists "Enrolled reads published swing presentations" on public.swing_presentations;
create policy "Enrolled reads published swing presentations" on public.swing_presentations for select to authenticated
 using ((select public.ta_can_read_swing_exercises()) and exists (
 select 1 from public.swing_exercises e where e.presentation_id=swing_presentations.id and e.published=true));
drop policy if exists "Admin manages swing slides" on public.swing_slides;
create policy "Admin manages swing slides" on public.swing_slides for all to authenticated
 using ((select public.ta_is_course_admin())) with check ((select public.ta_is_course_admin()));
drop policy if exists "Enrolled reads published swing slides" on public.swing_slides;
create policy "Enrolled reads published swing slides" on public.swing_slides for select to authenticated
 using ((select public.ta_can_read_swing_exercises()) and exists (
 select 1 from public.swing_exercises e where e.published=true
   and (e.blank_slide_id=swing_slides.id or e.answer_slide_id=swing_slides.id
     or (swing_slides.purpose in ('instruction','week') and
         e.presentation_id=swing_slides.presentation_id))));
drop policy if exists "Admin manages swing exercises" on public.swing_exercises;
create policy "Admin manages swing exercises" on public.swing_exercises for all to authenticated
 using ((select public.ta_is_course_admin())) with check ((select public.ta_is_course_admin()));
drop policy if exists "Enrolled reads published swing exercises" on public.swing_exercises;
create policy "Enrolled reads published swing exercises" on public.swing_exercises for select to authenticated
 using (published=true and (select public.ta_can_read_swing_exercises()));
drop policy if exists "Students see own swing annotations" on public.swing_attempts;
create policy "Students see own swing annotations" on public.swing_attempts for select to authenticated
 using (user_id=(select auth.uid()) and (select public.ta_can_read_swing_exercises())
 and exists(select 1 from public.swing_exercises e where e.id=exercise_id and e.published=true));
drop policy if exists "Students add own swing annotations" on public.swing_attempts;
create policy "Students add own swing annotations" on public.swing_attempts for insert to authenticated
 with check (user_id=(select auth.uid()) and (select public.ta_can_read_swing_exercises())
 and exists(select 1 from public.swing_exercises e where e.id=exercise_id and e.published=true));
drop policy if exists "Students edit own swing annotations" on public.swing_attempts;
create policy "Students edit own swing annotations" on public.swing_attempts for update to authenticated
 using (user_id=(select auth.uid()) and (select public.ta_can_read_swing_exercises())
 and exists(select 1 from public.swing_exercises e where e.id=exercise_id and e.published=true))
 with check (user_id=(select auth.uid()) and (select public.ta_can_read_swing_exercises())
 and exists(select 1 from public.swing_exercises e where e.id=exercise_id and e.published=true));
-- Private bucket: signed URLs only. No public image URLs.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('swing-exercises','swing-exercises',false,52428800,
 array['application/vnd.openxmlformats-officedocument.presentationml.presentation',
 'application/pdf','image/png','image/jpeg'])
on conflict(id) do update set public=false;
drop policy if exists "Admins upload swing files" on storage.objects;
create policy "Admins upload swing files" on storage.objects for insert to authenticated
 with check (bucket_id='swing-exercises' and (select public.ta_is_course_admin()));
drop policy if exists "Admins update swing files" on storage.objects;
create policy "Admins update swing files" on storage.objects for update to authenticated
 using (bucket_id='swing-exercises' and (select public.ta_is_course_admin()))
 with check (bucket_id='swing-exercises' and (select public.ta_is_course_admin()));
drop policy if exists "Admins delete swing files" on storage.objects;
create policy "Admins delete swing files" on storage.objects for delete to authenticated
 using (bucket_id='swing-exercises' and (select public.ta_is_course_admin()));
drop policy if exists "Signed slide reads for enrolled students" on storage.objects;
create policy "Signed slide reads for enrolled students" on storage.objects for select to authenticated
 using (
 bucket_id='swing-exercises' and (
 (select public.ta_is_course_admin()) or (
 (select public.ta_can_read_swing_exercises())
 and name like 'slides/%'
 and exists (
  select 1 from public.swing_slides s
  join public.swing_exercises e on
   (e.blank_slide_id=s.id or e.answer_slide_id=s.id or
    (s.purpose in ('instruction','week') and e.presentation_id=s.presentation_id))
    and e.published=true
  where s.image_path=storage.objects.name
 )
 )))
;
-- Enrollment and per-user annotations cannot be overridden from the browser.


-- Server-only import state, checked before fetching any conversion result.
create table if not exists public.swing_import_jobs (
 job_id text primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 source_path text not null,
 pdf_path text not null,
 status text not null default 'processing' check(status in ('processing','finished','error')),
 created_at timestamptz not null default now()
);
alter table public.swing_import_jobs enable row level security;
revoke all on public.swing_import_jobs from anon,authenticated;
-- The Edge Function creates, reads, and updates conversion jobs with its service role.
grant select, insert, update on public.swing_import_jobs to service_role;

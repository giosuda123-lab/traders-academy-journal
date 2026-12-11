-- Additive migration only. Existing video_url, RLS and Storage objects are retained.
begin;
alter table public.testimonials
  add column if not exists thumbnail_url text,
  add column if not exists bunny_embed_url text;
commit;
-- After applying, refresh PostgREST's schema cache.
notify pgrst, 'reload schema';

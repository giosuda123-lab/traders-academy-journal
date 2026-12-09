-- Private shared replay dataset. Run once in Supabase SQL Editor.
-- Existing replay access is authenticated users; no client upload/write policy.
insert into storage.buckets (id, name, public, file_size_limit)
values ('replay-history', 'replay-history', false, 20000000)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "Replay authenticated history read" on storage.objects;
create policy "Replay authenticated history read"
on storage.objects for select to authenticated
using (bucket_id = 'replay-history' and name = 'es-history-v1.csv.gz');

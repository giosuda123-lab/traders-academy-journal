-- Permit the original PDF only for enrolled readers of a fully published book.
drop policy if exists "Read published swing PDF" on storage.objects;
create policy "Read published swing PDF" on storage.objects for select to authenticated
using (bucket_id='swing-exercises' and (select public.ta_can_read_swing_exercises())
 and exists (select 1 from public.swing_presentations p
 where p.pdf_path=storage.objects.name and p.slide_count>0
 and p.slide_count=(select count(distinct e.blank_slide_id) from public.swing_exercises e
 where e.presentation_id=p.id and e.answer_slide_id is null and e.published)));

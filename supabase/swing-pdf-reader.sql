-- Apply once before publishing a page-by-page PDF.
alter table public.swing_exercises alter column answer_slide_id drop not null;

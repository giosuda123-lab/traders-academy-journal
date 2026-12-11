# Course duration sync

The learning page automatically sums existing `course_lessons.duration_seconds` values. Missing values are marked unknown and totals are lower bounds until all lessons are populated.

To import actual Bunny Stream metadata for every attached Bunny lecture:
1. In Bunny Stream library 813673, open API settings and copy the library API key (not the token authentication key).
2. In Supabase Edge Function Secrets add `BUNNY_STREAM_API_KEY`. Never put the value in GitHub or frontend JavaScript.
3. Deploy `supabase/functions/course-duration-sync/index.ts` as Edge Function `course-duration-sync`, with JWT verification enabled (or use CLI `supabase functions deploy course-duration-sync` from this repository).
4. Open /learn/ with an administrator account, turn on admin mode and click the new "ყველა ვიდეოს დრო Bunny-დან" button. Existing durations are overwritten only with valid matching Bunny metadata; missing, unmapped and YouTube videos retain their existing values. The summary reports unavailable records. YouTube or missing videos can be edited manually using the existing duration field.
5. Re-run after adding or replacing videos.

No database migration. Server verifies JWT and the administrator profile before reading Bunny or updating lesson durations. Existing course playback is not modified. Actual deployment and live data sync must be verified by an authorized administrator.

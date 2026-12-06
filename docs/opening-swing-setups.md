# Opening Swing Setups — deployment and test notes

## Addresses
- Students: https://tradersacademy.ge/swing/
- Administrators: https://tradersacademy.ge/swing/admin.html
- The new module is linked from the main menu, Learning Terminal, and admin dashboard.
- Reuses the original Traders Academy dark/gold theme.

## Setup (required BEFORE merging/publishing)
1. Run supabase/swing-exercises.sql from Supabase SQL Editor with project-admin privileges. This creates new tables and a private Storage bucket; existing course and Trade Journal data is not changed.
2. Create a CloudConvert API key with task.write and task.read permissions. IMPORTANT: uploaded PPTX files are processed by this third-party conversion service, so check its privacy/usage terms.
3. Install Supabase CLI, link project wodwjidgyztutjmopjga, add the secret CLOUDCONVERT_API_KEY through the CLI/dashboard, and deploy the swing-convert Edge Function. The function expects SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to be configured server-side (normally supplied by Supabase).
4. The Edge Function has verify_jwt=false at the gateway, but explicitly validates the caller's JWT via auth.getUser and verifies profiles.is_admin on every request. The CloudConvert API key must NEVER appear in site JavaScript.
5. Publish the GitHub Pages static code. Configure the Edge Function CORS origin if production is not exactly https://tradersacademy.ge.
6. The enrollment check uses course_enrollments with course_id price-action-preview, the same ID as the existing Learning Terminal. Admins may preview but need enrollment to save personal annotations.
7. Configure Supabase Storage and CloudConvert quotas for PPTX uploads. Files over 6 MB use TUS resumable chunks (6 MB each); PDFs are also accepted directly.

## Administrator
- Open /swing/admin.html while signed in as administrator.
- Upload PPTX or PDF with title. PPTX is converted on the server to PDF via CloudConvert; pages are then rendered client-side by PDF.js as up-to-2700px PNG images and uploaded to a private bucket.
- Set each slide role: ინსტრუქცია / კვირის სათაური / მოუნიშნავი გრაფიკი / მონიშნული გრაფიკი / გამოტოვება.
- Example from user's screenshot: pair slide 4 (blank chart) with slide 5 (annotated answer). These image previews are only examples; the original PPTX still needs to be supplied.
- Add as many exercise rows as needed. Manually select two distinct slides, enter title, week/date, instrument, timeframe, then choose მონახაზი or გამოქვეყნებული and save.
- For calibrated prices, choose the blank chart and click TWO horizontal levels; enter the price for each. The Y-to-price function uses linear interpolation. For normal charts, top-level price should exceed the lower-level price.

## Student
- Sign in and open /swing/ with enrollment.
- Open an exercise: the blank chart displays and personal annotations are fetched from swing_attempts by user ID and exercise ID.
- Supported tools: freehand, trend line, horizontal line, arrow, translucent rectangle, text, 2-point measurement, 3-point Measured Move, and Long/Short R/R with selectable 1R, 2R and 3R.
- Choose/edit/delete objects, drag endpoint handles, zoom/pan/fullscreen, undo and redo.
- Compare with the annotated teacher slide and return without clearing any objects.
- Annotations are saved separately in original slide pixel coordinates, not flattened onto PNG. Save statuses and manual retry are shown; temporary unsaved edits remain in per-user local browser storage if the network fails.
- Price and point annotations are shown only if administrator provided a valid two-level calibration; relative MM/RR distances still work without it.

## QA completed
- Logic tests passed for bullish/bearish MM, Long and Short 1/2/3R, incorrect stops, zero risk, calibrated point distances.
- A synthetic two-slide PPTX was converted LOCALLY with LibreOffice to PDF and rendered to PNG with PyMuPDF. Page count/order and aspect ratios were preserved (960×540 PDF to 2700×1519 PNG).
- Static code parsing checks run on the new JavaScript, HTML and CSS.

## QA NOT completed, before live deployment
- Actual CloudConvert API request from deployed Edge Function (needs user's CloudConvert key and deployment).
- Real PDF.js import of the uploaded original PowerPoint (only screenshot supplied, no PPTX).
- Browser login, enrolled-student saving/reopening, mobile touch interaction and cross-account RLS test against live Supabase (credentials and deployed DB not available).
- Publishing and end-to-end acceptance MUST wait for live staging test.

## Security
Private storage, signed download URLs, user-authenticated Supabase RLS for attempts, admin-only insert/update of slides and exercises, no secrets embedded in frontend. Signed URLs are time-limited bearer links; do not share them.

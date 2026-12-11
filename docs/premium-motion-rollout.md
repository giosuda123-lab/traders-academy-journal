# Premium Motion Experience — review and rollout

## Scope and checkpoint
Base: e5459beec7d2444351b402f884f2bf36d00d6191 (main after testimonial egress fix).
Changes are limited to six public marketing pages (home, course, about, referrals, blog listing/article), two scoped motion assets and test-only files. Original homepage sections, text, links and media-loading function were preserved; a product showcase is inserted between program content and articles. Its synthetic UI uses div/role heading rather than h1/h2/h3/p/.eyebrow so existing positional inline-admin keys are not shifted.
The original shared CSS, palette, fonts, Supabase clients, RLS, auth, payment, course, journal, Replay, Research and Swing application files are unchanged. No database migration.

## Design
CSS/vanilla JS/SVG; one-time varied section reveals; subtle hero glow, grid, fixed illustrative candle sequence; pointer spotlight on fine-pointer devices; mobile controls and native scroll-snap review carousel. No scroll hijacking. Proof statistics stay immediately visible. The product showcase includes five interactive demo tabs (journal, replay, research, course, swing), explicitly labelled synthetic figures and interface examples. Links open the real tools, not the demo; no user data or real backtest results are shown. No videos, embeds, fetch calls, storage or API requests are added by the motion code. Existing WebP covers render if supplied; otherwise retain the existing static placeholder. No automatic thumbnail generation or Bunny migration in this change.
Motion tokens: 160ms microinteraction, 240ms hover, 560ms reveal, 780ms hero, 80ms stagger. The ticker has a pause control; persistent hero/ticker animations stop when out of view or tab hidden. Reduced-motion mode turns animations off; desktop pointer tracking disabled on touch. No new external runtime dependencies.

## Verification and limitations
- Exact source comparison: existing main markup on homepage (excluding showcase), course, about, referrals and blog listing unchanged; homepage loadTestimonials function unchanged.
- JavaScript syntax checks passed for all six modified HTML inline scripts, new JS and fixture test.
- Prior user DevTools baseline (after egress fix, before this upgrade): 24 requests / 719 kB transferred / load 1.42 s; 0 testimonial media requests before Play. This is a single desktop session, not Lighthouse or a controlled comparison.
- Live Sydview and TradersAcademy navigation was blocked in the execution environment. The additional reference sites could be inspected as extracted content but their actual animation timing was not measured. No claims of reproducing Sydview's exact effects or of meeting 60 FPS / Lighthouse 90 / LCP / CLS / INP targets.
- tests/premium-motion.cjs and the PR workflow exercise the actual checked-out page using a local static server and mocked Supabase, at 1920, 1440, 1024, 768, 390, 360px. This is a browser smoke test, not a production network or authentication test. Inspect the PR Checks result; do not treat a queued run as a pass.

## Release gates
1. Review screenshots/live preview and compare against Sydview on desktop and mobile manually. Check header navigation, forms, focus, hero legibility, testimonial carousel, real video playback and close/switch. Verify all existing links and real authenticated product pages as a guest/student/admin; no regressions.
2. In a staging deployment capture DevTools Network with disabled cache and equivalent viewport/connection/data. Compare total requests/transferred bytes, and ensure 0 testimonial media or Bunny iframe requests before Play. Confirm the motion assets introduce only same-origin CSS and JS and no API requests.
3. Use Lighthouse mobile/desktop three runs each, median performance/LCP/CLS. Use Performance panel or field RUM for INP (Lighthouse TBT is not INP). Record 60 FPS goal with performance traces on representative hardware, including actual Safari/iOS and Android Chrome.
4. Merge only after validation. Revert the PR if unexpected visual or behavior regression; no database rollback necessary.

## Local fixture test
npm install --no-save --no-package-lock playwright@1.56.1
npx playwright install chromium
node tests/premium-motion.cjs

# Lesson-only forum — simplified release

Use **supabase/lesson-forum.sql** for a fresh installation only. Do not run the previous premium-forum.sql as well. If that larger migration was already installed, do not run this one; the simplified UI can read existing lesson topics using compatible APIs. No automatic drops or data deletion are performed. Verify the database state before installation and keep a backup. All four new tables have explicit RLS enabled; the private rate table has no direct client grants. Existing storage policies were inspected by the administrator earlier; recheck if they changed.

The forum reads the real Price Action curriculum through existing enrollment-protected course_modules and course_lessons. No hardcoded lesson names or duplicate curriculum records. User-provided current snapshot: 5 modules, 47 lessons (6/27/2/7/5). The actual count is live, not fixed.

Visible: lesson navigation and search, questions, replies, official admin/instructor answer label (admin in fresh minimal schema), private compressed chart uploads in questions, optional video timestamp in the course panel, basic admin hide/restore/close/resolve. Existing advanced forum source retained but not loaded; global notifications and sharing buttons removed from normal navigation. No polls, general categories, reputation or unrelated feed. No production database access or changes performed.

Release gate: both CI jobs pass, then backup, confirm old migration has not been applied, run the new SQL once, test real enrolled/non-enrolled accounts, chart upload and lesson panel, then merge. Browser and PostgreSQL fixture tests do not substitute for actual Supabase authorization and device tests.

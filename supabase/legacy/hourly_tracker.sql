-- Hourly Tracker: weekly-tracker style layout (product, style and hourly target per entry).
-- Safe to run more than once. Run in the Supabase SQL editor.
alter table public.hourly_progress
  add column if not exists product_type      text,
  add column if not exists style_description text,
  add column if not exists target            int default 0;

# GarmentHub — Factory ERP

A dark-themed, mobile-responsive ERP for the **Enugu Fashion & Garment Hub**.
Built with **React + Vite + Tailwind CSS** and a **Supabase** backend (Postgres,
Auth, RLS).

## Features

- 🔐 Email/password auth (Supabase) with **role-based access** — the sidebar and
  every route filter pages by the signed-in user's role.
- 📊 Dashboard, Director's executive view, and consolidated Reports (Recharts).
- 🏭 Production orders, Weekly Tracker (week navigation + **PDF export**), Hourly Tracker.
- 📦 Raw Materials, Finished Products, Stock Movements, Bin Book (auto stock decrement).
- 👥 Workers, Attendance (searchable picker, auto edit mode, auto OT calc).
- 🛒 Sales/POS with live VAT + discount, Customers, Suppliers, Finances.
- ⚡ Power Outage log with auto-calculated downtime.
- 🛡 Users & Roles admin page.

## Roles

| Role | Access |
|------|--------|
| admin / factory_admin / manager | Everything |
| director | Director's View |
| supervisor | Production, Weekly Tracker |
| office_admin | Workers, Attendance, Power Outage |
| storekeeper | Raw Materials, Finished Products, Stock Movements, Suppliers, Power Outage, Bin Book |
| floor_assistant | Weekly Tracker, Hourly Tracker |

## Setup

### Local development
Needs Docker and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm install
supabase start                # local database on ports 553xx
supabase db reset             # applies supabase/migrations
psql "postgresql://postgres:postgres@127.0.0.1:55322/postgres" -f supabase/seeds/dev.sql -f supabase/seeds/dev_store.sql   # optional demo data
cp .env.example .env.local    # fill in the local API URL and anon key from `supabase status`
npm run dev
```

The first account you create becomes the Administrator.

### Going live
See **[docs/deploy.md](docs/deploy.md)**. It covers the new Supabase project, Netlify, sign-in settings, moving old records across, and the launch checklist. WhatsApp and email updates are covered in [docs/notifications.md](docs/notifications.md).

## Notes

- The data layer is isolated in `src/lib/supabase.js` + `src/api/db.js`. Every
  page goes through the uniform `table(name)` CRUD helper.
- Internal-app RLS: any authenticated staff member can read/write operational
  tables; page visibility is enforced by role in the UI. Profile role changes
  are restricted to admin-tier users at the database level.
- Email confirmation: if you leave it enabled in Supabase Auth settings, new
  users must confirm via email before signing in. For quick internal testing you
  can disable it under **Authentication → Providers → Email**.

## Stack
React 18 · Vite 8 · Tailwind 3 · Supabase JS v2 · React Router 7 · Recharts · jsPDF

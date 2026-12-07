# Going live

This guide takes the app from the local development stack to a **new** hosted Supabase project and Netlify. It also covers bringing records across from the old system.

> The old live Supabase project is only ever *read* (step 6). Nothing here writes to it.

Before you start, have these ready:

- [Supabase CLI](https://supabase.com/docs/guides/cli) ≥ 2.60 and Node 22
- a Supabase account and a Netlify account (or any static host)
- for WhatsApp and email: see [notifications.md](notifications.md). You can go live without them and add them later.

## 1. Create the Supabase project

1. Go to supabase.com and choose **New project**. Pick the region nearest Nigeria (e.g. *West EU (Ireland)* or *Central EU (Frankfurt)*). Save the database password in a password manager.
2. In **Project Settings › General**, note the *Reference ID*.

## 2. Load the database structure

From the repository folder:

```bash
supabase login
```

```bash
supabase link --project-ref <reference-id>
```

```bash
supabase db push
```

`db push` runs every file in `supabase/migrations/` in order:

- tables, rules and access policies
- stores A and B
- the 9/12/3/6 schedule
- the old-data mover

It does **not** load the demo data in `supabase/seeds/`, which is for local development only.

Check it worked: **Table Editor** should list `staff`, `orders`, `store_items`, `notification_settings` and so on.

## 3. Sign-in settings

In **Authentication › URL Configuration**:

- **Site URL:** the address the app will live at, e.g. `https://garmenthub.netlify.app`
- **Redirect URLs:** add the same address followed by `/**`

Optional:

- **Authentication › Providers › Google:** turn on Google sign-in. The Google Cloud OAuth client needs the callback URL that Supabase shows there.
- **Authentication › Providers › Email:** decide whether new accounts must confirm their email first. Keep confirmation on for a public address.

## 4. Deploy the app (Netlify)

1. In Netlify: **Add new site › Import from Git**, then pick this repository. `netlify.toml` already sets the build command, output folder and deep-link rewrites.
2. In **Site configuration › Environment variables**, add these two values from Supabase **Project Settings › API**:

   ```
   VITE_SUPABASE_URL=https://<reference-id>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon public key>
   ```

3. Deploy. If the address differs from step 3, update the Site URL there.

## 5. First administrator

Open the app and choose **Create account**. The first account becomes **Administrator** automatically.

Every later account starts with **no access**. It sees a "Waiting for access" screen and can't read any data until you give it a role in **Users & Roles**, where new accounts are listed first.

Staff phone numbers and emails are visible only to Administrator, Factory Admin, Production Manager, Director and Office Admin. Other roles see names and teams. To change that list, edit `can_see_contacts()` in a new migration and `CONTACT_ROLES` in `src/auth/roles.js`.

Then:

1. Ask everyone else to create an account. Give them roles in **Users & Roles**. Once everyone is in, switch **New accounts** to *Closed*. The login page then hides "Create account", and the database refuses new sign-ups, including through Google. Open it again whenever someone joins.
2. Set up, in this order:
   - **Settings › Products & tasks:** products, their operations and difficulty 1–5.
   - **Teams:** the teams and each team's daily goal in points, then **Staff:** the staff, with phone numbers and emails. Goals belong to the team; everyone's work counts toward it.
   - **Store inventory:** items and opening stock.

You can bulk-load staff and store items from CSV in **Import Center** instead. Download each template, fill it in, and upload it. Team, store and supplier columns take names. Opening stock goes straight into the stock ledger.

## 6. Bring across old records (optional)

The old system kept workers, the Bin Book and raw materials in tables that the new screens don't use. Moving them takes two steps: copy the old rows into the new project's *old tables*, then press **Move old data**.

### 6a. Copy the old rows

Pick **one** of these:

**Option A: CSV (no command line).**

1. In the *old* app, open Workers, Bin Book (items and entries) and Raw Materials, and use **CSV** on each list. If a list has no CSV button, use Option B, or download the table from the old project's **Table Editor › Export to CSV**. That is read-only.
2. In the new app, go to **Import Center › Old tables**, and upload each file to its card: Workers, Bin Items, Bin Entries, Raw Materials.

   Bin entries are linked to bin items by `item_id`. If the CSV keeps the old ids, the link holds. If it doesn't, they are matched by item name and store.

**Option B: database copy (exact, keeps ids).**

Run this on your own computer. It only *reads* from the old project.

```bash
pg_dump "<OLD project connection string>" --data-only --no-owner \
  -t public.workers -t public.bin_items -t public.bin_entries -t public.raw_materials \
  -t public.attendance -t public.hourly_progress -t public.weekly_production_entries \
  -t public.daily_production -t public.power_outages -t public.production_orders \
  -t public.finished_products -t public.customers -t public.suppliers \
  -t public.sales_orders -t public.expenses -t public.stock_movements \
  > old-data.sql
```

```bash
psql "<NEW project connection string>" -f old-data.sql
```

Connection strings are under **Project Settings › Database › Connection string** (URI). Delete `old-data.sql` afterwards, because it holds staff phone numbers.

Option B also brings attendance, sales, customers, suppliers, finances, power outages and the old trackers. Those screens still use the same tables, so they need nothing else.

### 6b. Move them into the new tables

As an admin, open **Import Center**. The **Move old data** panel shows what's waiting. Press **Move**. You can also run `select public.migrate_legacy_data();` in the SQL editor.

What happens:

| Old | New |
|---|---|
| Workers | Staff. Department and status are mapped, the team is matched by name, and phone numbers are converted to +234. WhatsApp stays **off** until each person agrees. |
| Bin items | Store items with codes `ST-###`. Tape, chalk, pencil and pin become *Tools*. Opening stock is added. |
| Bin entries | *Issued* moves on their original dates, linked to a staff member or team where the name matches. |
| Raw materials | Store items under *Fabric*. Their current quantity becomes the opening stock, with GSM, batch and location in notes. |
| Attendance, hourly rows | Re-linked from the old worker to the new staff record. |

Stock is matched to the old Bin Book's **current stock**. Where the old issue history doesn't add up to it, one *Adjustment* line labelled "Balance correction" is added, so you can see it in the item's bin card.

It is safe to press again: rows already moved are skipped, so nothing doubles. The old tables are not changed. Old production orders are **not** converted, because they have no products or operations; they stay readable under *Being replaced › Old production orders*.

Afterwards, check:

- **Staff:** names, teams, and the "Moved from old Workers list" note
- **Store inventory:** levels match the last stock count
- **Attendance:** old days show the right people

## 7. WhatsApp and email updates

Follow [notifications.md](notifications.md) steps 1–5:

- provider secrets
- `supabase functions deploy send-updates`
- the two Vault secrets
- then test mode first

## 8. Launch check

- [ ] Sign in as admin, recorder and storekeeper. Each sees only their pages.
- [ ] Create a test account. It shows *Waiting for access*. Delete it, then close **New accounts**.
- [ ] Record work for one person, and check Overview, the team board and the staff profile update.
- [ ] Create an order with a delivery date, and check targets and *Where we're lagging*.
- [ ] Receive and issue one store item, and check the bin card balance.
- [ ] **Send test** under Settings › Notifications; the WhatsApp message and the email both arrive.
- [ ] Phone check: open the address on a phone and record work.
- [ ] Turn on **Send updates automatically** with test mode on. The next day, read *Recent runs*, then turn test mode off.
- [ ] Back-ups: on the Pro plan, daily back-ups are automatic. On the Free plan, export key tables weekly from Import Center or with `pg_dump`.

## Updating later

Database changes go in a new file in `supabase/migrations/`. Then run:

```bash
supabase db push
```

```bash
git push
```

Netlify rebuilds on push. If the Edge Function changed:

```bash
supabase functions deploy send-updates
```

## Demo mode (no database)

`npm run build:demo` (or any build with `VITE_DEMO=true`) makes a version that needs no database. It uses sample data held in the browser: about two weeks of hourly work across three teams, plus orders, products and store items. The login page offers one-tap demo accounts (Administrator, Manager, Recorder, Supervisor, Storekeeper, Director). Changes stay in that browser; **Reset demo** in the top strip starts again. No WhatsApp or email is sent.

Netlify builds every pull-request preview in demo mode (see `netlify.toml`), so previews never touch a real database.

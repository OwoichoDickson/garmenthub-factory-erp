# WhatsApp & email progress updates

Each active staff member can get an update at **9 AM, 12 PM, 3 PM and 6 PM** (close of work), factory time (Africa/Lagos). The update shows:

- their points and pieces today
- their top tasks today
- their points this week
- their team's points today against the **team's** daily goal, and their share of it

Goals belong to teams, not people (set them on **Teams**). Work is recorded every hour in **Record work**; each update counts everything recorded up to that time.

Admins control everything from **Settings › Notifications**:

- the on/off switch, which times and days, and WhatsApp and/or email
- test mode
- a preview of every person's message, a recent-runs log, and buttons to send now or send a test

## How it works

| Piece | Where |
|---|---|
| Numbers for each person | `notification_digest()` SQL function |
| Message text (WhatsApp, email HTML, template variables) | `supabase/functions/_shared/digest.js`, shared by the app preview and the sender |
| Sending | Edge Function `supabase/functions/send-updates` |
| Schedule | `pg_cron` job `send-updates`, at 08:00, 11:00, 14:00 and 17:00 UTC (= 9 AM, 12 PM, 3 PM and 6 PM in Lagos) |
| History | `notification_runs` and `notification_log` tables |

Safety rules built in:

- **Test mode is on by default.** In test mode, staff get nothing. Each run logs previews and sends one sample to the test number and test email.
- **No duplicates.** A person never gets the same checkpoint twice on the same channel. Running again only retries the ones that failed.
- **WhatsApp only with consent.** It goes only to staff with *WhatsApp updates* ticked and a `+234…` number. Email goes only to staff with an address and email turned on.

## Going live: checklist

### 1. WhatsApp (pick one)

WhatsApp only lets businesses start a conversation with an **approved message template**. Free text isn't allowed, so create this template first.

Template name: `daily_progress`. Category: *Utility*. Language: English. Body:

```
Hi {{1}}, here is your {{2}}.

Today: {{3}}
Top tasks: {{4}}
This week: {{5}}
Team: {{6}}

{{7}}
```

Example values for approval:

| Variable | Example |
|---|---|
| `{{1}}` | Ada |
| `{{2}}` | 12 PM update for Mon 7 Dec |
| `{{3}}` | 180 / 300 pts (60%) · 45 pieces |
| `{{4}}` | Hemming 20, Serging 15 |
| `{{5}}` | 820 / 1,800 pts (46%) |
| `{{6}}` | Team A: 640 / 850 pts (75%) · you're #2 of 9 |
| `{{7}}` | 120 pts to go. Keep going! |

**Option A: Meta WhatsApp Cloud API** (direct, cheapest)

1. Create a Meta Business account and a WhatsApp Business app, then add and verify the factory's business number.
2. Submit the template above and wait for approval.
3. Create a *permanent* access token for a system user with `whatsapp_business_messaging` permission.
4. Set the secrets:

```bash
supabase secrets set WHATSAPP_TOKEN=… WHATSAPP_PHONE_NUMBER_ID=… WHATSAPP_TEMPLATE=daily_progress WHATSAPP_TEMPLATE_LANG=en
```

**Option B: Twilio**

1. Register a WhatsApp sender in Twilio.
2. Create a Content Template with the same body, using variables `{{1}}` to `{{7}}`, and get it approved.
3. Set the secrets:

```bash
supabase secrets set TWILIO_ACCOUNT_SID=… TWILIO_AUTH_TOKEN=… TWILIO_WHATSAPP_FROM=whatsapp:+234… TWILIO_CONTENT_SID=HX…
```

### 2. Email (Resend)

1. Create a Resend account and verify the factory's domain (DNS records).
2. Set the secret:

```bash
supabase secrets set RESEND_API_KEY=re_…
```

3. In Settings › Notifications, set **Email from address**, for example `updates@yourfactory.ng`.

### 3. Deploy the function

```bash
supabase functions deploy send-updates
```

### 4. Let the schedule call it

Run once in the SQL editor of the hosted project:

```sql
select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
select vault.create_secret('<service role key>', 'service_role_key');
```

### 5. Test, then switch on

1. Fill in the test number and email, then press **Send test**.
2. Check the WhatsApp message and the email arrive.
3. Turn on **Send updates automatically**. Leave test mode on for a day and watch *Recent runs*.
4. Turn **test mode off**. Staff now get updates.

## Local development

The local stack uses a mock provider (`supabase/functions/.env.local`, which is gitignored). Run:

```bash
supabase functions serve --env-file supabase/functions/.env.local
```

Local Vault secrets for the schedule: `project_url` = `http://supabase_kong_garmentFactory:8000`, plus the local service role key. They are lost on `supabase db reset`.

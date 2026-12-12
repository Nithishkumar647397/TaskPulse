# TaskPulse

A personal reminder and progress-tracking platform built with Next.js (App Router), TypeScript, Tailwind CSS, Supabase (Auth, Postgres, RLS), Resend, and Gemini.

## Current Status: Phase 6 Complete (All Phases Built)
- Next.js App Router + strict TypeScript + Tailwind CSS project setup
- Complete Supabase Postgres schema with Row Level Security (RLS) on every table
- Supabase Auth (Sign up, Log in, Auth callback, Sign out) & protected routes
- Profile & Preferences page (`/profile`) for name, IANA timezone (default `Asia/Kolkata`), reminder channel (`Telegram` / `Email` / `Both`), Telegram linking, and reminder timing preferences
- Dashboard (`/dashboard`) with manual task creation/edit/delete, Overdue / Today / Upcoming (7 days) sections, optimistic completion checkboxes, daily/weekly recurrence generation, automatic `daily_stats` updates, and live daily streak
- Reminder Engine (`POST /api/cron/send-reminders`), Telegram Bot API + Resend HTML/plain-text delivery, inline Telegram `✅ Done` button, and scanner-safe public completion flow (`/complete/[token]`)
- Completed Tasks (`/completed`) with date-range & title filters, timing delta badges, and pagination (20/page)
- Personal Tracker (`/tracker`) with daily/weekly/series streaks, 7-day strip, 12-week activity heatmap, and 8-week completion bar chart
- Missed-task cron (`POST /api/cron/mark-missed`) + Vitest unit tests (`npm test`)
- Upload pipeline (`/upload`) with magic-byte validation, SheetJS/PapaParse + Gemini extraction, editable Review screen, atomic confirm via shared task creation, and upload history
- AI Coach (`/coach`) with 3-hour & material-change caching, 5/day refresh cap, rule-based fallback, Today's Focus interactive checkboxes, and streak-at-risk alerts
- Responsive 360px mobile UI, >=44px touch targets, reduced-motion support, and polished landing page (`/`)

---

## Setup Guide

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Supabase
1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase dashboard and run the migration files in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_phase2_recurrence.sql`
   - `supabase/migrations/0003_streak_rework.sql`
   - `supabase/migrations/0004_phase5_uploads.sql`
   - `supabase/migrations/0005_uploads_status_check.sql`
   - `supabase/migrations/0006_phase6_coach_cache.sql`
   - `supabase/migrations/0007_reminder_lead_times.sql`
   - `supabase/migrations/0008_telegram_channel.sql`
3. Verify under **Authentication -> URL Configuration**:
   - **Site URL**: `http://localhost:3000`
   - **Redirect URLs**: `http://localhost:3000/auth/callback`
4. Copy your keys from **Project Settings -> API**:
   - Project URL -> `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` `public` key -> `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` `secret` key -> `SUPABASE_SERVICE_ROLE_KEY` (server-only; never expose with `NEXT_PUBLIC_`)

### 3. Configure Resend, App URL & Cron Secret (Phase 3)
1. Create an API key at [resend.com](https://resend.com) and set `RESEND_API_KEY`.
2. Set `RESEND_FROM_EMAIL` (for Resend sandbox testing before adding a custom domain, you can use `TaskPulse <onboarding@resend.dev>` to send to your Resend account email; in production use a verified domain).
3. Set `APP_URL=http://localhost:3000` and `NEXT_PUBLIC_APP_URL=http://localhost:3000` (update to your production URL when deployed).
4. Generate a random secret for `CRON_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

### 4. Configure Telegram Reminders
1. Create a bot with [@BotFather](https://t.me/BotFather) on Telegram and copy the bot token (`TELEGRAM_BOT_TOKEN`) and bot username without `@` (`TELEGRAM_BOT_USERNAME`).
2. Generate a random webhook secret for `TELEGRAM_WEBHOOK_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Set `APP_URL` to a public HTTPS URL (your production domain, or an HTTPS tunnel like ngrok/cloudflared for local testing), then register the webhook:
   ```bash
   node scripts/set-telegram-webhook.ts
   ```
   Or using `curl`:
   ```bash
   curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -H "Content-Type: application/json" \
     -d "{\"url\":\"$APP_URL/api/telegram/webhook\",\"secret_token\":\"$TELEGRAM_WEBHOOK_SECRET\",\"allowed_updates\":[\"message\",\"callback_query\"]}"
   ```
4. Open **/profile**, choose **Telegram** (or **Both**), click **Connect Telegram**, and press **Start** in Telegram. Available bot commands: `/today`, `/stop`, `/help`.

### 5. Configure Gemini API (for Phases 5 & 6)
- Create an API key in Google AI Studio and set `GEMINI_API_KEY`.

### 6. Populate `.env.local`
Copy `.env.example` to `.env.local` (if not already present) and fill in your values:
```bash
cp .env.example .env.local
```

### 7. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

In development (`NODE_ENV=development`), open **/profile** to run local test triggers:
- **Run reminder check now** (`/api/cron/send-reminders`)
- **Run missed-task check now** (`/api/cron/mark-missed`)
- **Recompute my stats** (rebuilds `daily_stats` from `tasks` and verifies consistency)

Run unit tests:
```bash
npm test
```

---

## Production Cron Setup

### Option A: Vercel Cron
`vercel.json` configures both `/api/cron/send-reminders` (`*/5 * * * *`) and `/api/cron/mark-missed` (`0 2 * * *`).
Add `CRON_SECRET` to your Vercel project's **Environment Variables** — Vercel automatically sends `Authorization: Bearer <CRON_SECRET>` on each cron invocation.

### Option B: Supabase `pg_cron` + `pg_net`
Enable `pg_cron` and `pg_net` in Supabase (**Database -> Extensions**), then schedule a `POST` call every 5 minutes in SQL Editor:
```sql
select cron.schedule(
  'taskpulse-send-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR_APP_DOMAIN/api/cron/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', 'YOUR_CRON_SECRET'
    ),
    body := '{}'::jsonb
  );
  $$
);
```

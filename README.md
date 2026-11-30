# LinkedIn Scheduler

A small personal tool that posts to your own LinkedIn profile on a
schedule. LinkedIn only. No X. No monthly post limit: LinkedIn
allows 150 posts per member per day, which is far above one post a
day.

You write a post, add a picture if you want, pick a date and time,
and the app posts it for you when the time comes. You can also let
Muse schedule posts for you through an API endpoint (see "Let Muse
schedule posts" below).

## How it works

- The app is a small Next.js site hosted on Vercel.
- Posts and LinkedIn login tokens live in Supabase Postgres.
- Pictures live in a Supabase Storage bucket called `post-images`.
- A free job on cron-job.org calls the publish endpoint every
  10 minutes. It posts anything whose time has come.
- LinkedIn login tokens refresh themselves. Access tokens last
  60 days, refresh tokens last 365 days. If a refresh token runs
  out, open the app and connect LinkedIn again.

## Setup

### 1. Create a Supabase project

1. Go to https://supabase.com and create a free project.
2. Open the project, then go to **SQL Editor** and run the SQL in
   `supabase/migrations/20261130210000_init.sql`. It creates the
   `scheduled_posts` and `linkedin_tokens` tables and the
   `post-images` storage bucket.
3. Go to **Settings -> API** and copy two values:
   - Project URL (this is `NEXT_PUBLIC_SUPABASE_URL`)
   - `service_role` secret key (this is `SUPABASE_SERVICE_ROLE_KEY`)

   The service role key can do anything in your database. Keep it
   secret. It is only used on the server, never in the browser.

### 2. Create a LinkedIn developer app

1. Go to https://www.linkedin.com/developers/apps and create an app.
2. LinkedIn asks you to verify the app against a company page. If
   you do not have a company page, create a placeholder one. It only
   takes a few minutes and you do not need a real business.
3. On the app's **Products** tab, add these two products. Both are
   self-serve, you just tick a box and accept the terms. No review
   and no waiting.
   - **Share on LinkedIn** — lets the app post to your profile.
   - **Sign In with LinkedIn using OpenID Connect** — lets the app
     know who you are.
4. On the app's **Auth** tab, copy the **Client ID** and **Client
   Secret**. These are `LINKEDIN_CLIENT_ID` and
   `LINKEDIN_CLIENT_SECRET`.
5. On the same **Auth** tab, add an authorized redirect URL. It must
   be exactly your app's callback address, for example:

   `https://your-app-name.vercel.app/api/linkedin/callback`

   Use your real Vercel address. This same address goes in the env
   var `LINKEDIN_REDIRECT_URI`.

### 3. Push to GitHub and deploy on Vercel

1. Push this folder to a GitHub repo.
2. In Vercel, import the repo. Framework is detected as Next.js.
3. Add these env vars in Vercel (**Settings -> Environment
   Variables**). Make up long random strings for the three secrets.

   - `LINKEDIN_CLIENT_ID`
   - `LINKEDIN_CLIENT_SECRET`
   - `LINKEDIN_REDIRECT_URI` — e.g.
     `https://your-app-name.vercel.app/api/linkedin/callback`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `CRON_SECRET` — any long random string
   - `API_KEY` — any long random string, different from CRON_SECRET
   - `APP_PASSWORD` — the password to open the app

4. Deploy. You will get an address like
   `https://your-app-name.vercel.app`.

### 4. Connect LinkedIn and schedule a post

1. Open your Vercel address and enter the `APP_PASSWORD`.
2. Click **Connect LinkedIn** and approve it on LinkedIn.
3. Write a post, add a picture if you want, pick a date and time
   (Lagos time), and click **Save scheduled post**.

### 5. Set up the publish cron job

Vercel's free plan only allows a cron job once a day, which is not
often enough. Use a free job on https://cron-job.org instead:

1. Create a free account and add a job.
2. URL:
   `https://your-app-name.vercel.app/api/publish?secret=YOUR_CRON_SECRET`
3. Schedule: every 10 minutes.
4. Save and turn it on.

The job calls the app, and the app posts anything whose time has
come. If nothing is due, it does nothing.

## Let Muse schedule posts

Muse can schedule posts for you through the `POST /api/schedule`
endpoint, so you do not need Postpone any more.

- URL: `https://your-app-name.vercel.app/api/schedule`
- Auth: send the `API_KEY` as the `x-api-key` header, or as
  `?key=API_KEY` in the URL. Without the key the endpoint returns
  401.
- Body (JSON):

```json
{
  "text": "Your post text here...",
  "scheduled_for": "2026-12-01T09:00:00.000Z",
  "image_url": "https://example.com/picture.jpg"
}
```

- `text` is required, max 3000 characters.
- `scheduled_for` is required, an ISO datetime in the future.
- `image_url` is optional. When given, the server downloads the
  image and stores it in the `post-images` bucket, exactly like an
  image uploaded through the web form.
- Success returns the post id and scheduled time:

```json
{
  "ok": true,
  "id": "b3e1a2c4-...",
  "scheduled_for": "2026-12-01T09:00:00.000Z",
  "status": "scheduled"
}
```

The post goes into the same table as the web form, so it shows up
in the app's list and is published by the cron job when its time
comes.

**Sharing the key:** give the `API_KEY` to Muse through the secure
vault only. Never paste it in chat, in a message, or in a file that
gets shared. If the key ever leaks, change it in Vercel and share
the new one the same way.

## Endpoints

| Endpoint | Method | Auth | What it does |
| --- | --- | --- | --- |
| `/` | GET | `APP_PASSWORD` cookie | The app: login, compose, post list |
| `/api/auth/login` | POST | `APP_PASSWORD` form field | Sets the login cookie |
| `/api/auth/logout` | POST | — | Clears the login cookie |
| `/api/linkedin/auth` | GET | logged in | Starts LinkedIn login |
| `/api/linkedin/callback` | GET | LinkedIn | Finishes LinkedIn login, stores tokens |
| `/api/posts` | POST | logged in | Save a post from the web form |
| `/api/posts/[id]` | DELETE | logged in | Delete a scheduled post |
| `/api/schedule` | POST | `API_KEY` | Schedule a post from outside (Muse) |
| `/api/publish` | GET or POST | `CRON_SECRET` | Publish due posts |

## Limits to know

- LinkedIn allows 150 posts per member per day. One post a day is
  nowhere near that.
- A LinkedIn post can be 3000 characters. The form stops you at
  3000.
- Pictures must be under 10 MB.
- The LinkedIn access token lasts 60 days and refreshes itself.
  The refresh token lasts 365 days. After a year, reconnect
  LinkedIn in the app.
- Posting to a company page is not supported. This posts to your
  own personal profile only.

## Run it locally

```bash
cp .env.example .env   # fill in the values
npm install
npm run dev
```

Open http://localhost:3000.

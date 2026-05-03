# Deploying to Vercel

V1 deployment runbook. Total setup time: ~30 minutes.

## 1. Create the Postgres database

Pick one (any will work):

- **Neon** (recommended, generous free tier): https://console.neon.tech
- **Vercel Postgres**: https://vercel.com/dashboard/stores
- **Supabase**: https://supabase.com/dashboard/projects

Copy the **pooled connection string** — Vercel serverless functions need
pgBouncer-style pooling. For Neon/Supabase the URL ends in `?pgbouncer=true`.

## 2. Provision external services

| Service | Why | Where |
|---|---|---|
| Ticketmaster Discovery API | Tier 1 source (concerts, sports, theater) | https://developer.ticketmaster.com — free, instant |
| SeatGeek Platform | Tier 1 source + pricing | https://platform.seatgeek.com — free, instant |
| Bandsintown | Indie music venues | https://artists.bandsintown.com/support/api — request access |
| NYC Open Data app token | Higher rate limits on Parks dataset | https://data.cityofnewyork.us — optional |
| Mapbox | Venue geocoding + map | https://account.mapbox.com — free 100k req/mo |
| OpenAI | LLM category/tag enrichment | https://platform.openai.com — pay-as-you-go |
| PostHog | Product analytics (optional) | https://us.posthog.com |

## 3. Push to Vercel

```bash
cd nyc-events
vercel link            # link the directory
vercel env pull .env.local   # if you've already configured env vars
```

Set env vars (Vercel dashboard → Settings → Environment Variables) for
**Production** and **Preview**:

- `DATABASE_URL` — pooled connection string
- `TICKETMASTER_API_KEY`
- `SEATGEEK_CLIENT_ID`
- `BANDSINTOWN_APP_ID`
- `MAPBOX_TOKEN`, `NEXT_PUBLIC_MAPBOX_TOKEN`
- `OPENAI_API_KEY`
- `CRON_SECRET` — generate with `openssl rand -hex 32`
- `ADMIN_USERNAME`, `ADMIN_PASSWORD`

## 4. Initialize the database

```bash
# Locally with .env.local pointing at production DB:
npm run db:push        # creates tables
npm run seed:venues    # seed initial NYC venue list + categories/tags
npm run ingest -- --max=20    # smoke test with a small batch
```

## 5. Deploy

```bash
vercel --prod
```

The cron entry in [`vercel.json`](vercel.json) runs `/api/cron/ingest` every
6 hours. The first scheduled run will fully populate the database (~5–10
minutes for all Tier 1 sources).

## 6. Verify

- Visit your production URL — events should appear within minutes of the
  first cron run.
- Check `/admin` (basic auth) for the venue merge UI.
- Watch Vercel function logs for `=== Ingest pipeline ===` headers.

## Operational notes

- Vercel Hobby plan limits cron to once daily; bump to Pro ($20/mo) for the
  6h cadence.
- The cron route has `maxDuration = 800s` set in `vercel.json`. If the
  pipeline outgrows that, split source connectors into separate cron jobs.
- Mapbox geocoding cache lives in-memory per-process — cold serverless
  invocations re-hit Mapbox for venues. For sustained scale, add a Redis
  cache for `geocode()` results.

# NYC Events

A Next.js + Postgres aggregator for NYC events: concerts, sports, theater,
museums, festivals, fundraisers. Ingests from Tier 1 APIs (Ticketmaster,
SeatGeek, Bandsintown, NYC Open Data) plus JSON-LD scrapers for major
museums and music halls. Deduplicates across sources and exposes a
date/category/neighborhood filter UI.

## Stack

- Next.js 15 (App Router) + React 19 + Tailwind 4
- Prisma 6 + Postgres
- `cheerio` for HTML/JSON-LD parsing
- `openai` for batched event enrichment (category + vibe tags)
- Mapbox for venue geocoding + map view
- Vercel for hosting + cron

## Quick start

```bash
cp .env.example .env.local
# Fill in DATABASE_URL plus at least one source API key (TICKETMASTER_API_KEY)
# is the bare minimum for a useful first ingest run.

npm install
npx prisma generate
npm run db:push          # create tables
npm run seed:venues      # seed initial NYC venue list
npm run ingest           # run the full pipeline once
npm run dev              # start the UI at http://localhost:3000
```

## Pipeline

`scripts/ingest.ts` runs all enabled source connectors, stages their output,
resolves venues (fuzzy match + Mapbox geocoding fallback), deduplicates by
canonical key, upserts into the canonical event table, and runs an LLM
enrichment pass on new events. Designed to be invoked by Vercel Cron every
6 hours via `/api/cron/ingest`.

Run individual sources during development:

```bash
npm run ingest:source ticketmaster
npm run ingest:source jsonld:met
```

## Source layers

| Tier | Sources | Notes |
|------|---------|-------|
| 1 — APIs | Ticketmaster, SeatGeek, Bandsintown, NYC Open Data | Highest signal, lowest legal risk |
| 2 — JSON-LD | MET, MoMA, Whitney, Brooklyn Museum, BAM, Lincoln Center, Webster Hall, Bowery Ballroom, Eventbrite public pages | Generic JSON-LD `Event` extractor, configured per source |
| Phase 2 | Substack newsletters, Dice.fm, indie venues, comedy clubs | Out of v1 scope |
| Skip | Twitter/X, Partiful, Instagram | Legal/cost prohibitive |

## Admin

`/admin` exposes a venue-merge UI (basic auth via `ADMIN_USERNAME` /
`ADMIN_PASSWORD`). Use this when the venue resolver mistakenly creates
duplicate venues — the most common failure mode.

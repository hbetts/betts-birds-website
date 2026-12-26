# Betts’ Birds

A companion web app for the bird frame: the same collage of birds heard at the
window that the e-ink frame shows, with more range (today, 24 hours, week,
month, all time), a page for every bird (its calls, where it lives, when it
sings, links to Wikipedia, eBird and the Cornell Lab), stats, and a button to
share the site with friends.

Built with Next.js, Motion (springs, interruptible sheets, shared-element
transitions), Tailwind, Cloudflare R2 and Web Push. Artwork is the same
woodblock-style cut-outs the frame uses.

```
station/forward.py  (on the BirdNET-Pi)  --POST /api/ingest-->  Vercel  --push-->  phones
                                          --POST /api/ingest/clip-->
```

## Run it locally

```bash
npm install
cp .env.example .env.local     # fill in the tokens (see below)
npm run dev
node scripts/seed_demo.mjs     # example birds for the last 12 days
```

Open http://localhost:3000. Without the `R2_*` settings the data lives in `.data/`.

## Environment variables

| Name | What it is |
|---|---|
| `INGEST_TOKEN` | Shared secret the station sends as `Authorization: Bearer …` |
| `ADMIN_TOKEN` | Secret for `DELETE /api/ingest` (wipe data; `scripts/reset.mjs`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Web Push keys (`npx web-push generate-vapid-keys`) |
| `VAPID_SUBJECT` | `mailto:` or `https://` contact for the push service |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Cloudflare R2 bucket and an API token limited to it (Object Read & Write) |
| `R2_PUBLIC_URL` | The bucket's public address (r2.dev or a custom domain); recordings are linked from here |
| `STATION_TZ` | Station time zone, default `Africa/Kampala` |
| `NEXT_PUBLIC_STATION_NAME` | Shown in the header, default `Kampala` |
| `XC_API_KEY` | Optional xeno-canto key for better reference recordings |

## Connect the frame's Raspberry Pi

See [station/README.md](station/README.md). The forwarder is one Python file
with no dependencies; it posts whole days, so the app always mirrors the
station's database. The first real post replaces any demo data.

## What appears on the site

BirdNET gives every match a certainty. The rules in `src/lib/rules.ts` decide
which birds are shown, and the Settings page changes them (kept in
`rules.json`). Birds marked "not heard" on some days, or blocked for good, are in
`not-heard.json`. Birds BirdNET names wrongly here, and what they really are, are in
`corrections.json`. Day files keep every match, under the name BirdNET gave it. The birds held to the stricter
rule are in `src/data/rare.json`, made by `scripts/rare_birds.py`.

## Artwork

`scripts/import_art.py` builds `public/birds/*.webp` and `src/data/species.json`
from the cut-out paintings in the sibling `betts-birds` folders. Re-run it when
more birds have been painted and cut out, then commit.

## API

| Route | Purpose |
|---|---|
| `GET /api/detections?range=today\|24h\|week\|month\|all` | Species heard in the range, sized for the collage |
| `GET /api/species/:slug` | Counts, first/last heard, hourly rhythm, 30-day history, uploaded clips |
| `GET /api/species/:slug/media` | Wikipedia summary, range map, reference call, links (cached 30 days) |
| `GET /api/stats` | Tiles and charts for the Stats page |
| `GET /api/matches?date=YYYY-MM-DD` | Every match on a day with its certainty, shown on the site or not, and the rules (Settings page) |
| `POST /api/rules` | `{ sure, repeats, floor, rareSure }`: how sure a match must be to appear. Applies to every day, past ones too. No password; nothing is deleted |
| `POST /api/not-heard` | `{ sci, dates, heard }`: hide a false match on those days, or put it back (`heard: true`). No password; nothing is deleted |
| `POST /api/block` | `{ sci, blocked }`: never show a bird on any day, on the site or the frame, or let it back (`blocked: false`). No password; nothing is deleted |
| `POST /api/correct` | `{ sci, to, dates }` or `{ sci, to, always: true }`: what the site calls `sci` was really `to`, on those days or on every day past and to come. `{ sci, undo: true }` believes BirdNET's `sci` again. No password; nothing is deleted |
| `POST /api/ingest` | Station posts `{ days: [{date, detections, maybe}], events }`; `maybe` holds the matches it thinks too unsure to show. The answer includes the rules, the birds to keep off the frame (`blocked`, with today's wrong names) and `corrected` (BirdNET's name -> the real bird). Bird Frame follows the first two; it needs an update to draw the real bird on the frame |
| `POST /api/ingest/clip` | Station uploads a recording (multipart) |
| `GET/POST/DELETE /api/push` | Web Push subscription management. The site no longer has a button for this; devices already signed up still get alerts |

## Credits

Collage idea, frame and woodblock bundles: [AvianVisitors](https://github.com/Twarner491/AvianVisitors)
by Teddy Warner. Handwritten labels: Caveat (OFL). Reference material from
Wikipedia, Wikidata/Wikimedia Commons and xeno-canto, credited in place.

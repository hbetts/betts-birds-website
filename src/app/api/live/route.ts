import { getJSON } from "@/lib/store";
import { isNotHeard, loadCorrections, loadNotHeard, loadRules, shownLive } from "@/lib/detections";
import { realBird } from "@/lib/corrections";
import { DEFAULT_RULES, sameRules } from "@/lib/rules";
import { seeChanges } from "@/lib/fresh";
import { describe } from "@/lib/species";
import { LIVE_KEEP_SECONDS, LIVE_KEY, LIVE_SHARED_SECONDS, type LiveBird, type LiveFile, type LiveResponse } from "@/lib/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * What the garden mic is hearing: the last hour's birds with names and stickers.
 * Shared for a few seconds (server memo + Vercel's CDN), so storage reads stay
 * the same however many people watch.
 */
export async function GET(req: Request) {
  seeChanges(req);
  const [notHeard, corrections] = await Promise.all([loadNotHeard(), loadCorrections()]);
  const file = await getJSON<LiveFile>(LIVE_KEY, { maxAgeMs: LIVE_SHARED_SECONDS * 1000 });
  // Bird Frame already follows the site's rules; check for it only until it has caught up with a change
  const caughtUp = sameRules(file?.rules ?? DEFAULT_RULES, await loadRules());
  const shown = caughtUp ? () => true : await shownLive();
  const now = new Date();
  const sent = file ? Date.parse(file.sent) : 0;
  const birds = new Map<string, LiveBird>();
  for (const b of file?.birds ?? []) {
    const date = b.last.slice(0, 10); // the station's own date
    const sci = realBird(corrections, b.sci, date);
    if (sent - Date.parse(b.last) > LIVE_KEEP_SECONDS * 1000 || isNotHeard(notHeard, sci, date) || !shown(b.sci, date, b.conf ?? 0)) continue;
    const d = describe(sci, b.com);
    const bird: LiveBird = { sci, com: d.com, slug: d.slug, art: d.art, first: b.first, last: b.last, n: b.n, clip: b.clip ?? null };
    const same = birds.get(sci); // heard under its own name as well as a wrong one
    if (same) {
      const [old, late] = Date.parse(same.last) > Date.parse(bird.last) ? [bird, same] : [same, bird];
      bird.first = Date.parse(old.first) < Date.parse(late.first) ? old.first : late.first;
      bird.last = late.last;
      bird.n = old.n + late.n;
      bird.clip = late.clip ?? old.clip;
    }
    birds.set(sci, bird);
  }
  const body: LiveResponse = {
    now: now.toISOString(),
    sent: file?.sent ?? null,
    received: file?.received ?? null,
    listening: file?.listening ?? false,
    birds: [...birds.values()],
  };
  return Response.json(body, {
    headers: { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": `max-age=${LIVE_SHARED_SECONDS}` },
  });
}

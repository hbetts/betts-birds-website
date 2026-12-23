import { getJSON } from "@/lib/store";
import { isNotHeard, loadNotHeard, loadRules, shownLive } from "@/lib/detections";
import { DEFAULT_RULES, sameRules } from "@/lib/rules";
import { seeChanges } from "@/lib/fresh";
import { describe } from "@/lib/species";
import { LIVE_KEEP_SECONDS, LIVE_KEY, LIVE_SHARED_SECONDS, type LiveFile, type LiveResponse } from "@/lib/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * What the garden mic is hearing: the last hour's birds with names and stickers.
 * Shared for a few seconds (server memo + Vercel's CDN), so storage reads stay
 * the same however many people watch.
 */
export async function GET(req: Request) {
  seeChanges(req);
  const notHeard = await loadNotHeard();
  const file = await getJSON<LiveFile>(LIVE_KEY, { maxAgeMs: LIVE_SHARED_SECONDS * 1000 });
  // Bird Frame already follows the site's rules; check for it only until it has caught up with a change
  const caughtUp = sameRules(file?.rules ?? DEFAULT_RULES, await loadRules());
  const shown = caughtUp ? () => true : await shownLive();
  const now = new Date();
  const sent = file ? Date.parse(file.sent) : 0;
  const birds = (file?.birds ?? [])
    .filter((b) => sent - Date.parse(b.last) <= LIVE_KEEP_SECONDS * 1000)
    .filter((b) => !isNotHeard(notHeard, b.sci, b.last.slice(0, 10))) // the station's own date
    .filter((b) => shown(b.sci, b.last.slice(0, 10), b.conf ?? 0))
    .map((b) => {
      const d = describe(b.sci, b.com);
      return { sci: b.sci, com: d.com, slug: d.slug, art: d.art, first: b.first, last: b.last, n: b.n, clip: b.clip ?? null };
    });
  const body: LiveResponse = {
    now: now.toISOString(),
    sent: file?.sent ?? null,
    received: file?.received ?? null,
    listening: file?.listening ?? false,
    birds,
  };
  return Response.json(body, {
    headers: { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": `max-age=${LIVE_SHARED_SECONDS}` },
  });
}

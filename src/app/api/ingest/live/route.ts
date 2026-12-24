import { hasToken, unauthorized } from "@/lib/auth";
import { blockedIn, loadNotHeard, loadRules } from "@/lib/detections";
import { readRules } from "@/lib/rules";
import { putJSON } from "@/lib/store";
import { LIVE_KEY, type LiveBirdIn, type LiveFile } from "@/lib/live";

export const runtime = "nodejs";

const isTime = (s: unknown): s is string => typeof s === "string" && s.length <= 40 && !Number.isNaN(Date.parse(s));
const str = (s: unknown, max = 120) => (typeof s === "string" ? s.slice(0, max) : "");

/**
 * Bird Frame's live feed: { sent, listening, birds: [{ sci, com, first, last, n, conf, clip }] }.
 * Overwrites live.json whole; the station holds the last hour itself.
 */
export async function POST(req: Request) {
  if (!hasToken(req, "INGEST_TOKEN")) return unauthorized();
  const body = (await req.json().catch(() => null)) as { sent?: unknown; listening?: unknown; birds?: unknown; rules?: unknown } | null;
  if (!body || !isTime(body.sent) || !Array.isArray(body.birds)) {
    return Response.json({ error: "need sent and birds" }, { status: 400 });
  }
  const birds: LiveBirdIn[] = [];
  for (const b of body.birds.slice(0, 80) as Record<string, unknown>[]) {
    if (!b || !str(b.sci) || !isTime(b.first) || !isTime(b.last)) continue;
    const clip = str(b.clip, 400);
    birds.push({
      sci: str(b.sci),
      com: str(b.com),
      first: b.first,
      last: b.last,
      n: Math.max(1, Math.floor(Number(b.n) || 1)),
      conf: Number(b.conf) || undefined,
      clip: /^(https:\/\/|\/api\/file\/)/.test(clip) ? clip : null,
    });
  }
  const rules = readRules(body.rules);
  const file: LiveFile = { sent: body.sent, received: new Date().toISOString(), listening: body.listening !== false, birds, ...(rules ? { rules } : {}) };
  await putJSON(LIVE_KEY, file);
  // read afresh: servers holding older copies would have the frame redraw a bird on and off
  return Response.json({ ok: true, birds: birds.length, rules: await loadRules(), blocked: blockedIn(await loadNotHeard(true)) });
}

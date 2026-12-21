import { markNotHeard } from "@/lib/detections";

export const runtime = "nodejs";

/**
 * { sci, dates: ["YYYY-MM-DD"], heard?: boolean }: hide a false match on those days,
 * or put it back with heard: true. Open to anyone with the site's link, like the rest
 * of it: it only accepts birds the station really sent, and nothing is deleted.
 */
export async function POST(req: Request) {
  // a JSON body can't be posted from another website without its browser asking us first
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "json only" }, { status: 415 });
  const body = (await req.json().catch(() => null)) as { sci?: unknown; dates?: unknown; heard?: unknown } | null;
  const dates = body?.dates;
  if (typeof body?.sci !== "string" || !Array.isArray(dates) || !dates.length || dates.length > 1000 || !dates.every((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d))) {
    return Response.json({ error: "need sci and dates" }, { status: 400 });
  }
  const changed = await markNotHeard(body.sci, dates, body.heard === true);
  return Response.json({ ok: true, changed, at: Date.now() });
}

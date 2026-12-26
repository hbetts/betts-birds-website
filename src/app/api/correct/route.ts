import { correctBird, undoCorrection } from "@/lib/detections";
import { speciesBySci } from "@/lib/species";

export const runtime = "nodejs";
export const maxDuration = 60;

const isDates = (x: unknown): x is string[] =>
  Array.isArray(x) && x.length > 0 && x.length <= 1000 && x.every((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d));

/**
 * { sci, to, dates } or { sci, to, always: true }: what the site calls sci was really `to`.
 * { sci, undo: true }: believe BirdNET's sci again. Open to anyone with the site's link,
 * like "not heard": day files keep BirdNET's own names, so every correction can be undone.
 */
export async function POST(req: Request) {
  // a JSON body can't be posted from another website without its browser asking us first
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "json only" }, { status: 415 });
  const body = (await req.json().catch(() => null)) as { sci?: unknown; to?: unknown; dates?: unknown; always?: unknown; undo?: unknown } | null;
  const from = typeof body?.sci === "string" ? speciesBySci(body.sci)?.sci : undefined;
  if (from && body?.undo === true) {
    await undoCorrection(from);
    return Response.json({ ok: true, at: Date.now() });
  }
  const to = typeof body?.to === "string" ? speciesBySci(body.to)?.sci : undefined;
  const dates = body?.always === true ? null : body?.dates;
  if (!from || !to || from === to || !(dates === null || isDates(dates))) {
    return Response.json({ error: "need sci and to (two birds on the list), and dates or always" }, { status: 400 });
  }
  await correctBird(from, to, dates);
  return Response.json({ ok: true, at: Date.now() });
}

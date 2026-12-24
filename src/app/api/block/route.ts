import { setBlocked } from "@/lib/detections";
import { speciesBySci } from "@/lib/species";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * { sci, blocked }: never show a bird, on any day, or (blocked: false) allow it again.
 * Bird Frame keeps blocked birds off the e-ink frame too. Open to anyone with the site's
 * link, like "not heard": matches are still kept, and unblocking brings them all back.
 */
export async function POST(req: Request) {
  // a JSON body can't be posted from another website without its browser asking us first
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "json only" }, { status: 415 });
  const body = (await req.json().catch(() => null)) as { sci?: unknown; blocked?: unknown } | null;
  if (typeof body?.sci !== "string" || typeof body.blocked !== "boolean" || !speciesBySci(body.sci)) {
    return Response.json({ error: "need the sci of a bird on the list, and blocked" }, { status: 400 });
  }
  await setBlocked(body.sci, body.blocked);
  return Response.json({ ok: true, at: Date.now() });
}

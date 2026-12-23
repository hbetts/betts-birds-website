import { saveRules } from "@/lib/detections";
import { readRules } from "@/lib/rules";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * { sure, repeats, floor, rareSure }: change how sure a match must be to appear on the
 * site. Open to anyone with the site's link, like "not heard": nothing is deleted, and
 * the usual settings can always be put back.
 */
export async function POST(req: Request) {
  // a JSON body can't be posted from another website without its browser asking us first
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "json only" }, { status: 415 });
  const rules = readRules(await req.json().catch(() => null));
  if (!rules) return Response.json({ error: "need sure, repeats, floor and rareSure" }, { status: 400 });
  await saveRules(rules);
  return Response.json({ ok: true, rules, at: Date.now() });
}

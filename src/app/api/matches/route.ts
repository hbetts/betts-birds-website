import { sharedHeaders } from "@/lib/config";
import { matchesFor } from "@/lib/detections";
import { seeChanges } from "@/lib/fresh";
import { dayKey } from "@/lib/time";

export const runtime = "nodejs";

/** Every match BirdNET made on a day (today unless ?date=), shown on the site or not, and the rules in force. */
export async function GET(req: Request) {
  seeChanges(req);
  const date = new URL(req.url).searchParams.get("date") || dayKey();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Response.json({ error: "bad date" }, { status: 400 });
  return Response.json(await matchesFor(date), { headers: sharedHeaders });
}

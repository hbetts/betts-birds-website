import { statsFor } from "@/lib/detections";
import { sharedHeaders } from "@/lib/config";
import { seeChanges } from "@/lib/fresh";

export const runtime = "nodejs";

export async function GET(req: Request) {
  seeChanges(req);
  return Response.json(await statsFor(), { headers: sharedHeaders });
}

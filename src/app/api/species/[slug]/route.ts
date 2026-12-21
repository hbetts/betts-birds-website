import { speciesDetail } from "@/lib/detections";
import { sharedHeaders } from "@/lib/config";
import { seeChanges } from "@/lib/fresh";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  seeChanges(req);
  const { slug } = await ctx.params;
  const detail = await speciesDetail(slug);
  if (!detail) return Response.json({ error: "unknown bird" }, { status: 404 });
  return Response.json(detail, { headers: sharedHeaders });
}

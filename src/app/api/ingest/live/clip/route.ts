import { hasToken, unauthorized } from "@/lib/auth";
import { deleteKeys, listKeys, putFile } from "@/lib/store";
import { slugify } from "@/lib/species";
import { LIVE_CLIP_KEEP_SECONDS } from "@/lib/live";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BYTES = 2 * 1024 * 1024;

/** live/<YYYYMMDD-HHMMSS>-<slug>.<ext>: the stamp is station time, close enough for pruning. */
function stampMs(key: string): number | null {
  const m = /^live\/(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-/.exec(key);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

/**
 * multipart/form-data: file (short MP3 of the call just heard), sci, time (YYYYMMDD-HHMMSS).
 * Returns the public URL, which Bird Frame then puts on that bird in its next live post.
 * Recordings older than two hours are deleted here, so live/ never grows.
 */
export async function POST(req: Request) {
  if (!hasToken(req, "INGEST_TOKEN")) return unauthorized();
  const form = await req.formData();
  const file = form.get("file");
  const sci = String(form.get("sci") || "");
  const time = String(form.get("time") || "");
  if (!(file instanceof File) || !sci || !/^\d{8}-\d{6}$/.test(time)) {
    return Response.json({ error: "need file, sci, time" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) return Response.json({ error: "clip too large" }, { status: 413 });
  const ext = (file.name.split(".").pop() || "mp3").toLowerCase() === "wav" ? "wav" : "mp3";
  const key = `live/${time}-${slugify(sci)}.${ext}`;
  const url = await putFile(key, new Uint8Array(await file.arrayBuffer()), ext === "wav" ? "audio/wav" : "audio/mpeg");
  try {
    const newest = stampMs(key)!;
    const old = (await listKeys("live/")).filter((k) => {
      const t = stampMs(k);
      return t !== null && newest - t > LIVE_CLIP_KEEP_SECONDS * 1000;
    });
    await deleteKeys(old);
  } catch (e) {
    console.error("pruning live recordings failed", e); // must not lose the upload that worked
  }
  return Response.json({ ok: true, url });
}

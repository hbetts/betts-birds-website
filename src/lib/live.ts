/**
 * The Live page: what the garden mic is hearing right now. Bird Frame posts the
 * last hour's birds to /api/ingest/live (at once when a bird starts singing, then
 * at most every 8 s, and once a minute when nothing changes); the page works out
 * from the times which birds are still singing.
 */
import type { Rules } from "./rules";
import type { ArtDims } from "./species";

export const LIVE_KEY = "live.json";
/** A bird leaves the stage this long after its last call. */
export const LIVE_GONE_SECONDS = 30;
/** Birds listed under "Heard in the last hour". */
export const LIVE_KEEP_SECONDS = 3600;
/** How often an open Live page asks; answers are shared (server memo + CDN) for LIVE_SHARED_SECONDS. */
export const LIVE_POLL_SECONDS = 4;
export const LIVE_SHARED_SECONDS = 3;
/** No word from Bird Frame for this long = the mic is off (it posts at least once a minute). */
export const LIVE_OFFLINE_SECONDS = 150;
/** Live recordings are kept this long, then deleted. */
export const LIVE_CLIP_KEEP_SECONDS = 2 * 3600;

/** As Bird Frame sends it; times are ISO with the station's offset. `rules`: the ones it chose these birds by. */
export type LiveBirdIn = { sci: string; com: string; first: string; last: string; n: number; conf?: number; clip?: string | null };
export type LiveFile = { sent: string; received: string; listening: boolean; birds: LiveBirdIn[]; rules?: Rules };

export type LiveBird = {
  sci: string;
  com: string;
  slug: string;
  art: { perched?: ArtDims; flight?: ArtDims };
  first: string;
  last: string;
  n: number;
  clip: string | null;
};
export type LiveResponse = {
  /** Server time of this answer; with `received`, says how old the station's news is. */
  now: string;
  sent: string | null;
  received: string | null;
  listening: boolean;
  birds: LiveBird[];
};

export const STATION_TZ = process.env.STATION_TZ || "Africa/Kampala";
export const STATION_NAME = process.env.NEXT_PUBLIC_STATION_NAME || "Kampala";
/**
 * How often an open page in view asks the server for new birds (hidden tabs never ask).
 * Each check reads ~9 small files from R2: one tab in view all day is ~13,000 reads,
 * against R2's free 10 million a month.
 */
export const REFRESH_MINUTES = 1;
/**
 * Answers to those checks are shared for this long: the server keeps what it read, and
 * Vercel's CDN hands the same answer to everyone asking within it. So storage reads
 * stay about the same however many people (or bots) visit.
 */
export const SHARED_SECONDS = REFRESH_MINUTES * 60;
export const sharedHeaders = { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": `max-age=${SHARED_SECONDS}` };
/** Recordings kept in storage at most; past this the oldest are deleted. */
export const MAX_RECORDINGS_MB = 500;
/** Same count-to-size exponent the frame uses for its collage. */
export const COUNT_EXP = 0.4;
/** For this long after marking a bird, that browser asks for answers newer than its change. */
export const FRESH_MS = 3 * 60_000;

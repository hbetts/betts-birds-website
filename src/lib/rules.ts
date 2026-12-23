/**
 * How sure BirdNET must be before a bird appears on the website. Set on the
 * Settings page, kept in rules.json, and applied whenever a day is read, so a
 * change also covers past days and can be undone. Bird Frame has the same rule
 * for the frame (listen.trusted) and follows these for what it sends here.
 */
export type Rules = {
  sure: number; // one hearing this sure is enough
  repeats: number; // or this many hearings the same day (0 = repeats never count)...
  floor: number; // ...each at least this sure
  rareSure: number; // a bird hardly ever recorded near Kampala needs one hearing this sure
};

export const DEFAULT_RULES: Rules = { sure: 0.7, repeats: 4, floor: 0.5, rareSure: 0.97 };

/** Bird Frame ignores anything BirdNET is less than 50% sure of, so lower would change nothing. */
export const LOWEST = 0.5;
export const HIGHEST = 0.99;
export const MIN_REPEATS = 2;
export const MAX_REPEATS = 20;

const KEYS = ["sure", "repeats", "floor", "rareSure"] as const;
export const sameRules = (a: Rules, b: Rules) => KEYS.every((k) => a[k] === b[k]);

/** Rules from outside, or null if any part is missing or out of range. */
export function readRules(x: unknown): Rules | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  const share = (v: unknown): v is number => typeof v === "number" && v >= LOWEST && v <= HIGHEST;
  const n = r.repeats;
  if (!share(r.sure) || !share(r.floor) || !share(r.rareSure)) return null;
  if (typeof n !== "number" || !Number.isInteger(n) || (n !== 0 && (n < MIN_REPEATS || n > MAX_REPEATS))) return null;
  const round = (v: number) => Math.round(v * 100) / 100;
  return { sure: round(r.sure), repeats: n, floor: round(r.floor), rareSure: round(r.rareSure) };
}

/** Is a bird heard with these certainties on one day sure enough to show for that day? */
export function passes(confs: number[], rare: boolean, rules: Rules): boolean {
  if (rare) return confs.some((c) => c >= rules.rareSure);
  if (confs.some((c) => c >= rules.sure)) return true;
  return rules.repeats > 0 && confs.filter((c) => c >= rules.floor).length >= rules.repeats;
}

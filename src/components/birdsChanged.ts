import { FRESH_MS } from "@/lib/config";
import type { Rules } from "@/lib/rules";

/** Sent on window after a bird is marked, corrected or put back, or the rules change, so whatever is on screen reloads. */
export const BIRDS_CHANGED = "birds-changed";

let change: { server: number; here: number } | null = null;

/** Answers are shared for a minute; just after a change, ask for one that includes it. */
export function withChange(url: string): string {
  if (!change || Date.now() - change.here > FRESH_MS) return url;
  return `${url}${url.includes("?") ? "&" : "?"}fresh=${change.server}`;
}

async function send(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${r.status}`);
  change = { server: ((await r.json()) as { at: number }).at, here: Date.now() };
  window.dispatchEvent(new Event(BIRDS_CHANGED));
}

export const sendNotHeard = (sci: string, dates: string[], heard: boolean) => send("/api/not-heard", { sci, dates, heard });
export const sendBlocked = (sci: string, blocked: boolean) => send("/api/block", { sci, blocked });
/** What the site calls sci was really `to`, on these days or (dates left out) always. */
export const sendCorrection = (sci: string, to: string, dates?: string[]) => send("/api/correct", { sci, to, ...(dates ? { dates } : { always: true }) });
export const undoCorrection = (sci: string) => send("/api/correct", { sci, undo: true });
export const sendRules = (rules: Rules) => send("/api/rules", rules);

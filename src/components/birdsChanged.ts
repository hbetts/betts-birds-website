import { FRESH_MS } from "@/lib/config";

/** Sent on window after a bird is marked or put back, so whatever is on screen reloads. */
export const BIRDS_CHANGED = "birds-changed";

let change: { server: number; here: number } | null = null;

/** Answers are shared for a minute; just after a change, ask for one that includes it. */
export function withChange(url: string): string {
  if (!change || Date.now() - change.here > FRESH_MS) return url;
  return `${url}${url.includes("?") ? "&" : "?"}fresh=${change.server}`;
}

export async function sendNotHeard(sci: string, dates: string[], heard: boolean) {
  const r = await fetch("/api/not-heard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sci, dates, heard }) });
  if (!r.ok) throw new Error(`${r.status}`);
  change = { server: ((await r.json()) as { at: number }).at, here: Date.now() };
  window.dispatchEvent(new Event(BIRDS_CHANGED));
}

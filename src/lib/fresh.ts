import { FRESH_MS } from "./config";
import { forgetBefore } from "./store";

/**
 * `?fresh=<ms>` (the server's own time of a change, see /api/not-heard) skips what this
 * server read before then. The different address also gets past the shared CDN copy.
 */
export function seeChanges(req: Request) {
  const at = Number(new URL(req.url).searchParams.get("fresh"));
  if (at > Date.now() - FRESH_MS && at <= Date.now() + 5000) forgetBefore(at);
}

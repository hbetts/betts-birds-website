"use client";
import { useState } from "react";
import { fmtDay, plural } from "@/lib/format";
import { sendBlocked, sendNotHeard } from "./birdsChanged";
import { CorrectBird } from "./CorrectBird";

export function useSend() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const send = async (change: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await change();
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, failed, send };
}

export const Failed = () => <span role="alert" className="text-xs" style={{ color: "var(--seal)" }}>That didn&apos;t work. Try again.</span>;

/** On a bird's page: report it as a false match, for its latest day or every day so far, or block it for good. */
export function NotHeard({ sci, com, heardOn, notHeardOn, blocked }: { sci: string; com: string; heardOn: string[]; notHeardOn: string[]; blocked: boolean }) {
  const [asking, setAsking] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const { busy, failed, send } = useSend();
  const latest = heardOn.at(-1);
  const hide = async (change: () => Promise<void>) => {
    if (await send(change)) setAsking(false);
  };
  if (blocked) {
    return (
      <div className="mt-4 pt-3 border-t hairline text-sm flex flex-wrap items-center justify-between gap-2" style={{ color: "var(--ink-2)" }}>
        <span>Blocked: never shown on the website or the frame</span>
        <Block sci={sci} com={com} blocked />
      </div>
    );
  }
  if (!latest && !notHeardOn.length) return null;
  return (
    <div className="mt-4 pt-3 border-t hairline text-sm" style={{ color: "var(--ink-2)" }}>
      {notHeardOn.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Marked as not heard {notHeardOn.length > 3 ? `on ${plural(notHeardOn.length, "day")}` : `on ${notHeardOn.map((d) => fmtDay(d)).join(", ")}`}</span>
          <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => send(() => sendNotHeard(sci, notHeardOn, true))}>Put back</button>
        </div>
      )}
      {latest && !asking && !correcting && (
        <div className="flex flex-wrap gap-x-5">
          <button type="button" className="tap underline underline-offset-2 text-left" onClick={() => setCorrecting(true)}>
            Wrong bird? Say what it was
          </button>
          <button type="button" className="tap underline underline-offset-2 text-left" onClick={() => setAsking(true)}>
            No bird at all? Mark as not heard
          </button>
        </div>
      )}
      {latest && correcting && <CorrectBird sci={sci} com={com} date={latest} onClose={() => setCorrecting(false)} />}
      {latest && asking && (
        <div role="group" aria-label="Mark as not heard">
          <p>Hide this bird as a false match? You can put it back later. Only “Never show it” also takes it off the frame.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" autoFocus className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => hide(() => sendNotHeard(sci, [latest], false))}>
              Not heard on {fmtDay(latest)}
            </button>
            {heardOn.length > 1 && (
              <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => hide(() => sendNotHeard(sci, heardOn, false))}>
                Not heard on any day ({heardOn.length})
              </button>
            )}
            <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => hide(() => sendBlocked(sci, true))}>
              Never show it
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      )}
      {failed && <Failed />}
    </div>
  );
}

export function PutBack({ sci, com, dates }: { sci: string; com: string; dates: string[] }) {
  const { busy, failed, send } = useSend();
  return (
    <span className="flex items-center gap-2">
      {failed && <Failed />}
      <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => send(() => sendNotHeard(sci, dates, true))} aria-label={`Put back ${com}`}>Put back</button>
    </span>
  );
}

/** Never show a bird, on the website or the frame; or, once blocked, let it back. */
export function Block({ sci, com, blocked = false }: { sci: string; com: string; blocked?: boolean }) {
  const { busy, failed, send } = useSend();
  const label = blocked ? "Unblock" : "Never show this bird";
  return (
    <span className="flex items-center gap-2">
      {failed && <Failed />}
      <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => send(() => sendBlocked(sci, !blocked))} aria-label={blocked ? `Unblock ${com}` : `Never show ${com}`}>{label}</button>
    </span>
  );
}

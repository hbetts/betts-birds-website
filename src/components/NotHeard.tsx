"use client";
import { useState } from "react";
import { fmtDay, plural } from "@/lib/format";
import { sendNotHeard } from "./birdsChanged";

function useSend(sci: string) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const send = async (dates: string[], heard: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      await sendNotHeard(sci, dates, heard);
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

const Failed = () => <span role="alert" className="text-xs" style={{ color: "var(--seal)" }}>That didn&apos;t work. Try again.</span>;

/** On a bird's page: report it as a false match, for its latest day or every day so far. */
export function NotHeard({ sci, heardOn, notHeardOn }: { sci: string; heardOn: string[]; notHeardOn: string[] }) {
  const [asking, setAsking] = useState(false);
  const { busy, failed, send } = useSend(sci);
  const latest = heardOn.at(-1);
  const mark = async (dates: string[]) => {
    if (await send(dates, false)) setAsking(false);
  };
  if (!latest && !notHeardOn.length) return null;
  return (
    <div className="mt-4 pt-3 border-t hairline text-sm" style={{ color: "var(--ink-2)" }}>
      {notHeardOn.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Marked as not heard {notHeardOn.length > 3 ? `on ${plural(notHeardOn.length, "day")}` : `on ${notHeardOn.map((d) => fmtDay(d)).join(", ")}`}</span>
          <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => send(notHeardOn, true)}>Put back</button>
        </div>
      )}
      {latest && !asking && (
        <button type="button" className="tap underline underline-offset-2 text-left" onClick={() => setAsking(true)}>
          Wrong bird? Mark as not heard
        </button>
      )}
      {latest && asking && (
        <div role="group" aria-label="Mark as not heard">
          <p>Hide this bird as a false match? You can put it back later.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" autoFocus className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => mark([latest])}>
              Not heard on {fmtDay(latest)}
            </button>
            {heardOn.length > 1 && (
              <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => mark(heardOn)}>
                Not heard on any day ({heardOn.length})
              </button>
            )}
            <button type="button" className="btn" disabled={busy} onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      )}
      {failed && <Failed />}
    </div>
  );
}

export function PutBack({ sci, com, dates }: { sci: string; com: string; dates: string[] }) {
  const { busy, failed, send } = useSend(sci);
  return (
    <span className="flex items-center gap-2">
      {failed && <Failed />}
      <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => send(dates, true)} aria-label={`Put back ${com}`}>Put back</button>
    </span>
  );
}

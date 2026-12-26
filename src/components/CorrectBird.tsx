"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Correction } from "@/lib/model";
import { fmtDay, plural } from "@/lib/format";
import { allSpecies, type Species } from "@/lib/species";
import { BirdArt } from "./BirdArt";
import { sendCorrection, undoCorrection } from "./birdsChanged";
import { Failed, useSend } from "./NotHeard";

const MOST = 12;
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
const BIRDS = allSpecies.filter((s) => s.art.perched || s.art.flight).map((s) => ({ s, text: ` ${plain(s.com)} ${plain(s.sci)}` }));

/** Birds with every typed word at the start of one of theirs, likeliest near Kampala first. */
function find(typed: string, not: string): Species[] {
  const words = plain(typed).split(" ").filter(Boolean);
  if (!words.length) return [];
  return BIRDS.filter(({ s, text }) => s.sci !== not && words.every((w) => text.includes(` ${w}`)))
    .map(({ s }) => s)
    .sort((a, b) => a.rank - b.rank);
}

/** "That was really another bird": pick which one, then for one day or always. */
export function CorrectBird({ sci, com, date, onClose }: { sci: string; com: string; date: string; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [real, setReal] = useState<Species | null>(null);
  const { busy, failed, send } = useSend();
  const found = useMemo(() => find(typed, sci), [typed, sci]);
  const save = async (dates?: string[]) => {
    if (real && (await send(() => sendCorrection(sci, real.sci, dates)))) onClose();
  };
  if (real) {
    return (
      <div role="group" aria-label="Correct this bird">
        <div className="flex items-center gap-3">
          <span className="w-14 h-14 relative shrink-0"><BirdArt species={real} /></span>
          <p className="min-w-0">
            Not {com}, but <b style={{ color: "var(--ink)" }}>{real.com}</b>
            <button type="button" className="tap block underline underline-offset-2 text-left" disabled={busy} onClick={() => setReal(null)}>Pick another</button>
          </p>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" autoFocus className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => save()}>Always</button>
          <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => save([date])}>Only on {fmtDay(date)}</button>
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
        <p className="mt-2 text-[13px]">
          “Always” covers past days and every time from now on, so a real {com} would be called {real.com} too. You can undo it.
        </p>
        {failed && <Failed />}
      </div>
    );
  }
  return (
    <div role="group" aria-label="Correct this bird">
      <label>
        <span className="block mb-1.5">What was it really?</span>
        {/* 16px, or iPhones zoom in on the box */}
        <input type="search" autoFocus autoComplete="off" className="field !text-base" placeholder="Type a name, such as bee-eater" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <ul className="mt-1 max-h-72 overflow-y-auto sheet-scroll" aria-label="Birds found">
        {found.slice(0, MOST).map((s) => (
          <li key={s.sci}>
            <button type="button" className="tap w-full flex items-center gap-3 px-1 py-1.5 text-left rounded-lg hover:bg-black/5 dark:hover:bg-white/5" onClick={() => setReal(s)}>
              <span className="w-10 h-10 relative shrink-0"><BirdArt species={s} /></span>
              <span className="min-w-0">
                <span className="block font-medium leading-tight" style={{ color: "var(--ink)" }}>{s.com}</span>
                <span className="block text-[13px] italic">{s.sci}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className="text-[13px]">
        {typed.trim() && !found.length ? "No bird by that name on the list." : found.length > MOST ? `${plural(found.length - MOST, "more bird")}. Keep typing to narrow it down.` : ""}
      </p>
      <button type="button" className="btn -ml-3" onClick={onClose}>Cancel</button>
    </div>
  );
}

export function UndoCorrection({ sci, com }: { sci: string; com: string }) {
  const { busy, failed, send } = useSend();
  return (
    <span className="flex items-center gap-2 shrink-0">
      {failed && <Failed />}
      <button type="button" className="chip" style={{ background: "var(--paper-3)" }} disabled={busy} onClick={() => send(() => undoCorrection(sci))} aria-label={`Undo the correction of ${com}`}>Undo</button>
    </span>
  );
}

const when = (c: Correction) => (c.always ? "Always" : c.dates.length > 3 ? `On ${plural(c.dates.length, "day")}` : `On ${c.dates.map((d) => fmtDay(d)).join(", ")}`);

export function Corrections({ list }: { list: Correction[] }) {
  return (
    <ul className="divide-y hairline text-sm">
      {list.map((c) => (
        <li key={`${c.from.sci}|${c.to.sci}`} className="hairline flex items-center gap-3 py-2 min-h-14">
          <span className="w-11 h-11 relative shrink-0"><BirdArt species={c.to} /></span>
          <span className="flex-1 min-w-0 leading-snug" style={{ color: "var(--ink-2)" }}>
            <Link href={`/bird/${c.from.slug}`} className="hover:underline underline-offset-2">{c.from.com}</Link> is really{" "}
            <Link href={`/bird/${c.to.slug}`} className="font-medium hover:underline underline-offset-2" style={{ color: "var(--ink)" }}>{c.to.com}</Link>
            <span className="block text-[13px]" style={{ color: "var(--muted)" }}>{when(c)}</span>
          </span>
          <UndoCorrection sci={c.from.sci} com={c.from.com} />
        </li>
      ))}
    </ul>
  );
}

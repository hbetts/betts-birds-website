"use client";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import type { MatchesResponse } from "@/lib/model";
import { DEFAULT_RULES, HIGHEST, LOWEST, MAX_REPEATS, MIN_REPEATS, passes, sameRules, type Rules } from "@/lib/rules";
import { fmtDay, plural } from "@/lib/format";
import { sendRules } from "./birdsChanged";
import { BirdArt } from "./BirdArt";
import { Header } from "./Header";
import { Block } from "./NotHeard";
import { CorrectBird, Corrections, UndoCorrection } from "./CorrectBird";
import { Segmented, Switch } from "./ui";
import { usePolling } from "./usePolling";

const pct = (v: number) => `${Math.floor(v * 100 + 1e-6)}%`; // rounded down, so 96.9% never reads as the 97% it missed
const PAGE = 100;

type Match = MatchesResponse["birds"][number] & { best: number; shown: boolean; why: string };

/** Whether these rules show the bird that day, and if not, what it lacks. */
function judge(b: MatchesResponse["birds"][number], rules: Rules): Match {
  const confs = b.calls.map((c) => c.conf);
  const best = Math.max(...confs);
  const shown = !b.notHeard && passes(confs, b.rare, rules);
  let why = "";
  if (b.blocked) why = "Blocked";
  else if (b.notHeard) why = "Marked as not heard";
  else if (!shown && b.rare) why = `Rare here, so it needs ${pct(rules.rareSure)}`;
  else if (!shown) {
    const n = confs.filter((c) => c >= rules.floor).length;
    why = `Needs ${pct(rules.sure)} once` + (rules.repeats ? `, or ${pct(rules.floor)} ${rules.repeats} times (${n} on this day)` : "");
  }
  return { ...b, best, shown, why };
}

export function SettingsView() {
  const [day, setDay] = useState<string | null>(null); // null = today, also after midnight
  const { data, error, reload } = usePolling<MatchesResponse>(day ? `/api/matches?date=${day}` : "/api/matches");
  const [draft, setDraft] = useState<Rules | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<"saved" | "failed" | null>(null);

  const rules = draft ?? data?.rules ?? DEFAULT_RULES;
  const changed = !!data && !!draft && !sameRules(draft, data.rules);
  const edit = (part: Partial<Rules>) => {
    setDraft({ ...rules, ...part });
    setNote(null);
  };
  const save = async () => {
    setSaving(true);
    setNote(null);
    try {
      await sendRules(rules);
      await reload(); // the saved rules are in the answer before the draft goes
      setDraft(null);
      setNote("saved");
    } catch {
      setNote("failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Header />
      <main id="main" className="relative z-10 mx-auto w-full max-w-[1180px] safe-x pb-16 flex-1">
        <h1 className="display text-[2.4rem] sm:text-[3rem] pt-8 sm:pt-10">Settings</h1>
        <p className="mt-3 max-w-[60ch]" style={{ color: "var(--muted)" }}>
          BirdNET says how sure it is of every bird it hears. Choose how sure it must be before a bird appears on this website.
        </p>
        {error && !data && <p className="mt-6" style={{ color: "var(--seal)" }}>Could not load the settings.</p>}
        {!data && !error && <p className="mt-6" style={{ color: "var(--ink-soft)" }}>Loading…</p>}
        {data && (
          <>
          <a href="#matches-title" className="tap inline-flex items-center mt-2 underline underline-offset-2 lg:hidden">See every match</a>
          <div className="mt-5 lg:mt-8 grid lg:grid-cols-[380px_minmax(0,1fr)] gap-6 lg:gap-10 items-start">
            <section className="card p-5 sm:p-6 lg:sticky lg:top-[84px]" aria-labelledby="rules-title">
              <h2 id="rules-title" className="title text-xl">What appears on the website</h2>
              <Slider label="Most birds" hint="Heard once, at least this sure" value={rules.sure} onChange={(sure) => edit({ sure })} />
              <Slider label="Rare birds" hint="Hardly ever recorded near Kampala" value={rules.rareSure} onChange={(rareSure) => edit({ rareSure })} />
              <div className="mt-5 pt-5 border-t hairline">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium">Birds heard again and again</div>
                    <div className="text-[13px]" style={{ color: "var(--muted)" }}>Several less certain matches in a day also count. Not for rare birds.</div>
                  </div>
                  <Switch checked={rules.repeats > 0} onChange={(on) => edit({ repeats: on ? DEFAULT_RULES.repeats : 0 })} label="Count birds heard again and again" />
                </div>
                {rules.repeats > 0 && (
                  <>
                    <Slider label="Times in a day" value={rules.repeats} min={MIN_REPEATS} max={MAX_REPEATS} show={(n) => `${n} times`} onChange={(repeats) => edit({ repeats })} />
                    <Slider label="Each at least" value={rules.floor} onChange={(floor) => edit({ floor })} />
                  </>
                )}
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-2">
                <button type="button" className="btn-primary disabled:opacity-45" disabled={!changed || saving} onClick={save}>
                  {saving ? "Saving…" : "Save"}
                </button>
                {changed && !saving && <button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button>}
                {!sameRules(rules, DEFAULT_RULES) && !saving && <button type="button" className="btn" onClick={() => edit(DEFAULT_RULES)}>Usual settings</button>}
              </div>
              <p role="status" className="mt-3 text-[13px]" style={{ color: note === "failed" ? "var(--seal)" : "var(--muted)" }}>
                {note === "failed" ? "That didn’t work. Try again." : note === "saved" ? "Saved. The whole site now follows this." : "Changes the site for everyone, past days included. Nothing is deleted. The frame keeps its own rule."}
              </p>
            </section>
            <div className="min-w-0 grid gap-8">
              {data.corrections.length > 0 && (
                <section aria-labelledby="corrected-title" className="card p-5 sm:p-6">
                  <h2 id="corrected-title" className="title text-xl">Corrected birds</h2>
                  <p className="text-[13px]" style={{ color: "var(--muted)" }}>What BirdNET says, and what it really is.</p>
                  <div className="mt-2"><Corrections list={data.corrections} /></div>
                </section>
              )}
              {data.blocked.length > 0 && <Blocked birds={data.blocked} />}
              <Matches data={data} rules={rules} trying={changed} day={day} onDay={setDay} />
            </div>
          </div>
          </>
        )}
      </main>
    </>
  );
}

function Slider({ label, hint, value, onChange, min, max, show = pct }: { label: string; hint?: string; value: number; onChange: (v: number) => void; min?: number; max?: number; show?: (v: number) => string }) {
  const id = useId();
  const share = max === undefined; // a certainty, moved in whole per cents
  return (
    <div className="mt-5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="font-medium">{label}</label>
        <span className="title text-lg tabular-nums">{show(value)}</span>
      </div>
      {hint && <div id={`${id}-hint`} className="text-[13px]" style={{ color: "var(--muted)" }}>{hint}</div>}
      <input
        id={id}
        type="range"
        className="scrub tap mt-1"
        min={share ? LOWEST * 100 : min}
        max={share ? HIGHEST * 100 : max}
        value={share ? Math.round(value * 100) : value}
        aria-valuetext={show(value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(share ? Number(e.target.value) / 100 : Number(e.target.value))}
      />
    </div>
  );
}

/** Birds never shown on any day. Blocked from a bird's own page, or from the matches below. */
function Blocked({ birds }: { birds: MatchesResponse["blocked"] }) {
  return (
    <section aria-labelledby="blocked-title" className="card p-5 sm:p-6">
      <h2 id="blocked-title" className="title text-xl">Blocked birds</h2>
      <p className="text-[13px]" style={{ color: "var(--muted)" }}>Never shown on the website or the frame.</p>
      <ul className="mt-2 divide-y hairline">
        {birds.map((b) => (
          <li key={b.sci} className="hairline flex items-center gap-3 py-2 min-h-14">
            <span className="w-11 h-11 relative shrink-0 opacity-60"><BirdArt species={b} /></span>
            <Link href={`/bird/${b.slug}`} className="flex-1 min-w-0 font-medium leading-tight hover:underline underline-offset-2">{b.com}</Link>
            <Block sci={b.sci} com={b.com} blocked />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Matches({ data, rules, trying, day, onDay }: { data: MatchesResponse; rules: Rules; trying: boolean; day: string | null; onDay: (d: string | null) => void }) {
  const [view, setView] = useState<"bird" | "time">("bird");
  const birds = useMemo(() => data.birds.map((b) => judge(b, rules)).sort((a, b) => b.best - a.best || b.calls.length - a.calls.length), [data, rules]);
  const shown = birds.filter((b) => b.shown);
  const hidden = birds.filter((b) => !b.shown);
  const past = data.dates.filter((d) => d !== data.today);
  const waiting = data.date !== (day ?? data.today);
  return (
    <section aria-labelledby="matches-title" className="min-w-0">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="matches-title" className="title text-2xl mr-auto scroll-mt-20">Every match</h2>
        <select className="field !w-auto" aria-label="Day" value={day ?? ""} onChange={(e) => onDay(e.target.value || null)}>
          <option value="">Today</option>
          {past.map((d) => <option key={d} value={d}>{fmtDay(d, true)}</option>)}
        </select>
        <Segmented id="matches" label="List matches" value={view} onChange={setView} options={[{ value: "bird", label: "By bird" }, { value: "time", label: "By time" }]} />
      </div>
      <p className="mt-2 text-sm" style={{ color: "var(--muted)" }} aria-live="polite">
        {birds.length === 0
          ? "No matches on this day."
          : `${plural(shown.length, "bird")} ${trying ? "would be shown" : "shown"}, ${hidden.length} ${trying ? "would be hidden" : "hidden"}${trying ? ". Not saved yet." : "."}${view === "bird" ? " Open a bird to correct or block it." : ""}`}
      </p>
      {!data.all && birds.length > 0 && (
        <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          Bird Frame sent only the birds it was sure of on this day, so less certain matches are missing.
        </p>
      )}
      <div className="mt-4" style={{ opacity: waiting ? 0.5 : 1 }} aria-busy={waiting}>
        {view === "bird" ? (
          <>
            <Group title={trying ? "Would be on the website" : "On the website"} birds={shown} date={data.date} />
            <Group title={trying ? "Would be hidden" : "Hidden"} birds={hidden} date={data.date} />
          </>
        ) : (
          <ByTime key={data.date} birds={birds} />
        )}
      </div>
    </section>
  );
}

function Group({ title, birds, date }: { title: string; birds: Match[]; date: string }) {
  const [correcting, setCorrecting] = useState<string | null>(null);
  if (!birds.length) return null;
  return (
    <div className="mb-8">
      <h3 className="eyebrow mb-1">{title}</h3>
      <ul className="divide-y hairline">
        {birds.map((b) => (
          <li key={b.sci} className="hairline">
            <details className="group">
              <summary className="flex items-center gap-3 py-2 min-h-14 list-none [&::-webkit-details-marker]:hidden">
                <span className="w-11 h-11 relative shrink-0" style={{ opacity: b.shown ? 1 : 0.6 }}><BirdArt species={b} /></span>
                <span className="flex-1 min-w-0">
                  <span className="block font-medium leading-tight">{b.com}</span>
                  <span className="block text-[13px] leading-snug" style={{ color: "var(--muted)" }}>
                    {b.really && <span className="block" style={{ color: "var(--ink)" }}>Counted as {b.really.com}</span>}
                    {b.why || `${plural(b.calls.length, "match", "matches")}${b.rare ? " · rare here" : ""}`}
                  </span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block title text-lg tabular-nums leading-tight">{pct(b.best)}</span>
                  <span className="block text-[12px]" style={{ color: "var(--muted)" }}>{b.calls.length > 1 ? `best of ${b.calls.length}` : "one match"}</span>
                </span>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 group-open:rotate-180" style={{ color: "var(--faint)" }}><path d="M4 6l4 4 4-4" /></svg>
              </summary>
              <div className="pb-4 sm:pl-14">
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(116px,1fr))] gap-x-5 max-h-64 overflow-y-auto sheet-scroll text-sm tabular-nums" aria-label={`Matches for ${b.com}`}>
                  {b.calls.map((c, i) => (
                    <li key={i} className="flex justify-between py-0.5">
                      <span style={{ color: "var(--muted)" }}>{c.t}</span>
                      <span>{pct(c.conf)}</span>
                    </li>
                  ))}
                </ul>
                {correcting === b.sci ? (
                  <div className="mt-3 text-sm" style={{ color: "var(--ink-2)" }}><CorrectBird sci={b.sci} com={b.com} date={date} onClose={() => setCorrecting(null)} /></div>
                ) : (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/bird/${b.really?.slug ?? b.slug}`} className="tap inline-flex items-center text-sm underline underline-offset-2">About {b.really ? "the real" : "this"} bird</Link>
                    {b.really ? (
                      <UndoCorrection sci={b.sci} com={b.com} />
                    ) : (
                      <span className="flex flex-wrap gap-2">
                        <button type="button" className="chip" style={{ background: "var(--paper-3)" }} onClick={() => setCorrecting(b.sci)}>Wrong bird?</button>
                        <Block sci={b.sci} com={b.com} blocked={b.blocked} />
                      </span>
                    )}
                  </div>
                )}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ByTime({ birds }: { birds: Match[] }) {
  const [limit, setLimit] = useState(PAGE);
  const calls = useMemo(() => birds.flatMap((b) => b.calls.map((c) => ({ ...c, b }))).sort((x, y) => y.t.localeCompare(x.t)), [birds]);
  return (
    <>
      <ul className="divide-y hairline">
        {calls.slice(0, limit).map(({ t, conf, b }, i) => (
          <li key={i} className="hairline flex items-center gap-3 py-1.5 min-h-11 text-[15px]">
            <span className="tabular-nums text-sm" style={{ color: "var(--muted)" }}>{t}</span>
            <span className="w-8 h-8 relative shrink-0" style={{ opacity: b.shown ? 1 : 0.6 }}><BirdArt species={b} /></span>
            <span className="flex-1 min-w-0">
              <Link href={`/bird/${b.slug}`} className="hover:underline underline-offset-2">{b.com}</Link>
              {b.really && <span className="text-[13px]" style={{ color: "var(--muted)" }}> · counted as {b.really.com}</span>}
              {!b.shown && <span className="text-[13px]" style={{ color: "var(--muted)" }}> · hidden</span>}
            </span>
            <span className="tabular-nums font-medium">{pct(conf)}</span>
          </li>
        ))}
      </ul>
      {calls.length > limit && (
        <button type="button" className="chip mt-4" onClick={() => setLimit(limit + 5 * PAGE)}>Show more ({(calls.length - limit).toLocaleString()} left)</button>
      )}
    </>
  );
}

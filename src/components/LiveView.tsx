"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { BirdArt } from "./BirdArt";
import { Header } from "./Header";
import { usePolling } from "./usePolling";
import { fmtTime, plural } from "@/lib/format";
import { LIVE_GONE_SECONDS, LIVE_OFFLINE_SECONDS, LIVE_POLL_SECONDS, type LiveBird, type LiveResponse } from "@/lib/live";

/** A bird still counts as singing this soon after its last call (Bird Frame posts at most every 8 s). */
const SINGING_SECONDS = 12;
/** A bird that turns up never shows for less than this, even if the news reached us late. */
const MIN_SHOW_SECONDS = 10;

type Seen = { last: string; heardAt: number; until: number; order: number };

type Stage = { at: number; seen: Map<string, Seen>; next: number };

/**
 * Times in this browser's clock for each bird: when its last call was (heardAt)
 * and when it leaves the stage (until), worked out from an answer that arrived
 * at `at`. Only differences between the station's own times, and between the
 * server's own times, are used, so wrong clocks on the PC or the phone don't matter.
 */
function advance(stage: Stage, data: LiveResponse, at: number): Stage {
  const seen = new Map(stage.seen);
  let next = stage.next;
  if (data.sent) {
    const waited = data.received ? Math.max(0, Date.parse(data.now) - Date.parse(data.received)) : 0;
    for (const b of data.birds) {
      const prev = seen.get(b.sci);
      if (prev && prev.last === b.last) continue;
      const heardAt = at - (Date.parse(data.sent) - Date.parse(b.last) + waited);
      let until = heardAt + LIVE_GONE_SECONDS * 1000;
      const onStage = !!prev && prev.until > at;
      if (!onStage && until > at) until = Math.max(until, at + MIN_SHOW_SECONDS * 1000);
      seen.set(b.sci, { last: b.last, heardAt, until, order: onStage ? prev.order : next++ });
    }
  }
  return { at, seen, next };
}

function useClock(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** One player for the page: a bird's latest recording. */
function usePlayer() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    const a = new Audio();
    a.preload = "none";
    const onT = () => setProgress(a.duration ? a.currentTime / a.duration : 0);
    const onEnd = () => {
      setPlaying(null);
      setProgress(0);
    };
    a.addEventListener("timeupdate", onT);
    a.addEventListener("ended", onEnd);
    a.addEventListener("pause", onEnd);
    audio.current = a;
    return () => {
      a.pause();
      a.removeEventListener("timeupdate", onT);
      a.removeEventListener("ended", onEnd);
      a.removeEventListener("pause", onEnd);
    };
  }, []);
  const toggle = useCallback(
    async (b: LiveBird) => {
      const a = audio.current;
      if (!a || !b.clip) return;
      if (playing === b.sci) {
        a.pause();
        return;
      }
      document.querySelectorAll("audio").forEach((o) => o.pause());
      a.pause();
      a.src = b.clip;
      setFailed(null);
      try {
        await a.play();
        setPlaying(b.sci);
        setProgress(0);
      } catch {
        setFailed(b.sci);
      }
    },
    [playing],
  );
  return { playing, progress, failed, toggle };
}

export function LiveView() {
  const { data, at, error } = usePolling<LiveResponse>("/api/live", LIVE_POLL_SECONDS * 1000);
  const now = useClock();
  const [stage, setStage] = useState<Stage>({ at: 0, seen: new Map(), next: 0 });
  if (data && at !== stage.at) setStage(advance(stage, data, at)); // a new answer: update the times
  const seen = stage.seen;
  const player = usePlayer();
  const reduced = useReducedMotion();

  const onStage = useMemo(
    () =>
      (data?.birds ?? [])
        .filter((b) => (seen.get(b.sci)?.until ?? 0) > now)
        .sort((a, b) => seen.get(a.sci)!.order - seen.get(b.sci)!.order),
    [data, seen, now],
  );

  const recent = useMemo(() => [...(data?.birds ?? [])].sort((a, b) => Date.parse(b.last) - Date.parse(a.last)), [data]);

  const silentFor = data?.received ? (Date.parse(data.now) - Date.parse(data.received)) / 1000 : Infinity;
  const status: "loading" | "live" | "off" | "never" = !data ? "loading" : !data.received ? "never" : data.listening && silentFor < LIVE_OFFLINE_SECONDS ? "live" : "off";

  return (
    <>
      <Header />
      <main id="main" className="relative z-10 mx-auto w-full max-w-[1180px] safe-x pb-12 flex-1">
        <div className="pt-8 sm:pt-10 mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="display text-[2.4rem] sm:text-[3rem]">Live from the garden.</h1>
            <p className="mt-2 max-w-[52ch]" style={{ color: "var(--muted)" }}>
              Birds appear the moment the garden mic hears them and fly off {LIVE_GONE_SECONDS} seconds after they stop. Tap one to hear its call.
            </p>
          </div>
          <StatusPill status={status} received={data?.received ?? null} />
        </div>

        {error && !data && <p style={{ color: "var(--seal)" }}>Could not reach the garden just now. Trying again…</p>}

        <section aria-label="Singing now" aria-live="polite" className="card relative overflow-hidden px-3 py-6 sm:p-8 min-h-[320px] sm:min-h-[380px] flex items-center justify-center">
          <AnimatePresence mode="popLayout">
            {onStage.length > 0 ? (
              <motion.ul key="stage" layout className="w-full flex flex-wrap justify-center gap-x-2 gap-y-6 sm:gap-x-6">
                <AnimatePresence mode="popLayout">
                  {onStage.map((b) => (
                    <StageBird key={b.sci} bird={b} seen={seen.get(b.sci)!} now={now} reduced={!!reduced} player={player} />
                  ))}
                </AnimatePresence>
              </motion.ul>
            ) : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-center px-4">
                <Quiet status={status} reduced={!!reduced} received={data?.received ?? null} />
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        <section className="mt-10" aria-labelledby="recent-h">
          <div className="flex items-baseline justify-between gap-3 mb-3">
            <h2 id="recent-h" className="title text-[1.35rem]">Heard in the last hour</h2>
            {recent.length > 0 && <span className="mono text-xs" style={{ color: "var(--faint)" }}>{plural(recent.length, "bird")}</span>}
          </div>
          {recent.length === 0 ? (
            <p style={{ color: "var(--ink-soft)" }}>{data ? "Nothing yet. Every bird the mic hears stays listed here for an hour." : "Loading…"}</p>
          ) : (
            <ul className="card divide-y" style={{ borderColor: "var(--hairline)" }}>
              {recent.map((b) => {
                const s = seen.get(b.sci);
                const singing = s && now - s.heardAt < SINGING_SECONDS * 1000;
                const ago = s ? Math.max(0, (now - s.heardAt) / 1000) : null;
                return (
                  <li key={b.sci} className="flex items-center gap-3 px-3 sm:px-4 py-2.5" style={{ borderColor: "var(--hairline)" }}>
                    <span className="w-12 h-12 relative shrink-0">
                      <BirdArt species={b} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <Link href={`/bird/${b.slug}`} className="block truncate font-medium hover:underline underline-offset-2">
                        {b.com}
                      </Link>
                      <span className="block text-xs mono truncate" style={{ color: singing ? "var(--accent)" : "var(--faint)" }}>
                        {singing ? "singing now" : ago === null ? fmtTime(b.last) : agoLabel(ago)} · {plural(b.n, "call")}
                      </span>
                    </span>
                    <PlayButton bird={b} player={player} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}

function agoLabel(s: number) {
  if (s < 60) return `${Math.round(s)} s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : "an hour ago";
}

type Player = ReturnType<typeof usePlayer>;

function StageBird({ bird, seen, now, reduced, player }: { bird: LiveBird; seen: Seen; now: number; reduced: boolean; player: Player }) {
  const since = Math.max(0, (now - seen.heardAt) / 1000);
  const singing = since < SINGING_SECONDS;
  const left = Math.max(0, Math.min(1, (seen.until - now) / (LIVE_GONE_SECONDS * 1000)));
  const playing = player.playing === bird.sci;
  return (
    <motion.li
      layout
      initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: 24 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.85, y: -40, transition: { duration: 0.5, ease: "easeIn" } }}
      transition={{ type: "spring", bounce: 0.35, duration: 0.6 }}
      className="w-[calc(50%-4px)] max-w-[200px] sm:w-[190px] flex flex-col items-center"
    >
      <button
        type="button"
        onClick={() => player.toggle(bird)}
        disabled={!bird.clip}
        aria-label={bird.clip ? `${playing ? "Stop" : "Play"} the ${bird.com} just heard` : `${bird.com}: recording on its way`}
        className="relative w-full aspect-square rounded-[18px] pressable disabled:cursor-default"
        style={{ background: playing ? "var(--accent-soft)" : "transparent" }}
      >
        <motion.span
          className="absolute inset-[6%] block"
          style={{ filter: "var(--sticker-shadow)" }}
          animate={singing && !reduced ? { y: [0, -5, 0], rotate: [0, -1.5, 0] } : { y: 0, rotate: 0 }}
          transition={singing && !reduced ? { duration: 1.4, repeat: Infinity, ease: "easeInOut" } : { duration: 0.4 }}
        >
          <BirdArt species={bird} eager />
        </motion.span>
        {bird.clip && (
          <span
            className="absolute right-1.5 bottom-1.5 w-9 h-9 rounded-full flex items-center justify-center"
            style={{ background: playing ? "var(--accent)" : "var(--ink)", color: playing ? "var(--accent-ink)" : "var(--paper)", boxShadow: "var(--shadow-pop)" }}
            aria-hidden
          >
            {playing ? <PauseGlyph /> : <PlayGlyph />}
          </span>
        )}
      </button>
      <div className="mt-2 w-full text-center">
        <Link href={`/bird/${bird.slug}`} className="title text-[15px] sm:text-[17px] leading-tight hover:underline underline-offset-2 line-clamp-2">
          {bird.com}
        </Link>
        <div className="mono text-[11px] mt-1 h-4 flex items-center justify-center gap-1.5" style={{ color: singing ? "var(--accent)" : "var(--faint)" }}>
          {singing ? (
            <>
              <SoundBars reduced={reduced} /> singing
            </>
          ) : (
            `${Math.round(since)} s ago`
          )}
        </div>
        <div className="mx-auto mt-1.5 h-[3px] w-16 rounded-full overflow-hidden" style={{ background: "var(--surface-2)" }} aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${left * 100}%`, background: singing ? "var(--accent)" : "var(--line)", transition: "width 1s linear" }} />
        </div>
      </div>
    </motion.li>
  );
}

function PlayButton({ bird, player }: { bird: LiveBird; player: Player }) {
  const playing = player.playing === bird.sci;
  if (!bird.clip) {
    return <span className="text-xs shrink-0" style={{ color: "var(--faint)" }}>no recording</span>;
  }
  const r = 19;
  const c = 2 * Math.PI * r;
  return (
    <button
      type="button"
      onClick={() => player.toggle(bird)}
      aria-label={`${playing ? "Stop" : "Play"} the ${bird.com} recording`}
      className="pressable relative shrink-0 w-11 h-11 rounded-full flex items-center justify-center"
      style={{ background: playing ? "var(--accent)" : "var(--ink)", color: playing ? "var(--accent-ink)" : "var(--paper)" }}
    >
      {playing ? <PauseGlyph /> : <PlayGlyph />}
      {playing && (
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 44 44" aria-hidden>
          <circle cx="22" cy="22" r={r} fill="none" stroke="currentColor" strokeOpacity={0.9} strokeWidth="2" strokeDasharray={c} strokeDashoffset={c * (1 - player.progress)} />
        </svg>
      )}
      {player.failed === bird.sci && <span className="sr-only">This recording could not be played.</span>}
    </button>
  );
}

function StatusPill({ status, received }: { status: "loading" | "live" | "off" | "never"; received: string | null }) {
  const live = status === "live";
  const text = status === "loading" ? "Connecting…" : live ? "Listening now" : status === "never" ? "Mic not connected yet" : `Mic off · last heard from ${fmtTime(received)}`;
  return (
    <span
      className="inline-flex items-center gap-2 h-9 px-3.5 rounded-full text-sm font-medium"
      style={{ background: live ? "var(--accent-soft)" : "var(--surface)", color: live ? "var(--accent)" : "var(--muted)" }}
      role="status"
    >
      <span className="relative flex w-2.5 h-2.5">
        {live && <span className="absolute inset-0 rounded-full animate-ping" style={{ background: "var(--accent)", opacity: 0.5 }} />}
        <span className="relative w-2.5 h-2.5 rounded-full" style={{ background: live ? "var(--accent)" : "var(--line)" }} />
      </span>
      {text}
    </span>
  );
}

function Quiet({ status, reduced, received }: { status: "loading" | "live" | "off" | "never"; reduced: boolean; received: string | null }) {
  if (status === "loading") return <p style={{ color: "var(--ink-soft)" }}>Connecting to the garden…</p>;
  if (status !== "live") {
    return (
      <>
        <p className="title text-[1.3rem]">The garden mic is off just now.</p>
        <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          {status === "never" ? "Birds will show up here once Bird Frame starts listening." : `Last heard from it at ${fmtTime(received)}, Kampala time. Birds will show up here when it is back on.`}
        </p>
      </>
    );
  }
  return (
    <>
      <div className="mx-auto mb-4 w-14 h-14 rounded-full flex items-center justify-center relative" style={{ background: "var(--accent-soft)", color: "var(--accent)" }} aria-hidden>
        {!reduced && <span className="absolute inset-0 rounded-full animate-ping" style={{ background: "var(--accent-soft)" }} />}
        <MicGlyph />
      </div>
      <p className="title text-[1.3rem]">Listening…</p>
      <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>Nothing singing right now. Birds will pop up here as soon as one calls.</p>
    </>
  );
}

function SoundBars({ reduced }: { reduced: boolean }) {
  return (
    <span className="inline-flex items-end gap-[2px] h-3" aria-hidden>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="w-[2px] rounded-full"
          style={{ background: "currentColor", height: "100%", originY: 1 }}
          animate={reduced ? { scaleY: 0.6 } : { scaleY: [0.3, 1, 0.45, 0.8, 0.3] }}
          transition={reduced ? undefined : { duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

const PlayGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M4 2.8v10.4c0 .8.9 1.3 1.6.9l8-5.2c.6-.4.6-1.3 0-1.7l-8-5.2C4.9 1.5 4 2 4 2.8z" /></svg>
);
const PauseGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden><rect x="3" y="2" width="3.5" height="12" rx="1" /><rect x="9.5" y="2" width="3.5" height="12" rx="1" /></svg>
);
const MicGlyph = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </svg>
);

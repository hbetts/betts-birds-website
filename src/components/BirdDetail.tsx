"use client";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { Clip, SpeciesDetail, SpeciesMedia, SpeciesSummary } from "@/lib/model";
import { fmtDateTime, fmtDay, hourLabel, plural, relTime } from "@/lib/format";
import { BirdArt } from "./BirdArt";
import { StatusBadge } from "./ui";
import { fmtGrams } from "./BirdCard";

const fmtLongDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: process.env.NEXT_PUBLIC_STATION_TZ || "Africa/Kampala", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
import { AudioPlayer } from "./AudioPlayer";
import { Bars } from "./Bars";
import { RangeMap } from "./RangeMap";
import { useMediaQuery } from "./usePolling";
import { NotHeard } from "./NotHeard";
import { Corrections } from "./CorrectBird";
import { BIRDS_CHANGED, withChange } from "./birdsChanged";

type Seed = Pick<SpeciesSummary, "sci" | "com" | "slug" | "art"> & Partial<SpeciesSummary>;
type Pose = "perched" | "flight";

/**
 * Everything about one bird. In the sheet it is a single column; on its own
 * page (`wide`) the painting, map and links sit on the left with the story,
 * recordings and charts on the right.
 */
export function BirdDetail({ slug, seed, shared = true, wide = false }: { slug: string; seed?: Seed; shared?: boolean; wide?: boolean }) {
  const [detail, setDetail] = useState<SpeciesDetail | null>(null);
  const [media, setMedia] = useState<SpeciesMedia | null>(null);
  const [missing, setMissing] = useState(false);
  const [pose, setPose] = useState<Pose | null>(null);
  const reduced = useReducedMotion();
  const twoCols = useMediaQuery("(min-width: 1024px)");

  // the parent keys this component by slug, so state starts fresh for each bird
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(withChange(`/api/species/${slug}`), { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d: SpeciesDetail) => alive && setDetail(d))
        .catch(() => alive && setMissing(true));
    load();
    window.addEventListener(BIRDS_CHANGED, load);
    fetch(`/api/species/${slug}/media`)
      .then((r) => (r.ok ? r.json() : null))
      .then((m: SpeciesMedia | null) => alive && m && setMedia(m))
      .catch(() => {});
    return () => {
      alive = false;
      window.removeEventListener(BIRDS_CHANGED, load);
    };
  }, [slug]);

  const bird = detail ?? seed;
  if (!bird) {
    return <div className="p-6 text-sm" style={{ color: "var(--ink-soft)" }}>{missing ? "This bird is not in the list." : "Loading…"}</div>;
  }
  const hasArt = !!(bird.art.perched || bird.art.flight);
  const bothPoses = !!(bird.art.perched && bird.art.flight);
  const best = bird.art.best && bird.art[bird.art.best] ? bird.art.best : undefined;
  const shownPose: Pose = pose ?? best ?? (bird.art.perched ? "perched" : "flight");
  const link = (label: string) => media?.links.find((l) => l.label.startsWith(label));
  const paragraphs = media?.wikipedia?.extract.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  const genus = bird.sci.split(" ")[0];
  const epithet = bird.sci.split(" ").slice(1).join(" ");
  const station = detail?.station?.lat !== undefined && detail.station.lon !== undefined ? { lat: detail.station.lat, lon: detail.station.lon, name: detail.station.name } : undefined;

  const hero = (
    <div className="card relative overflow-hidden">
      <div className="bird-hero absolute inset-0" aria-hidden />
      <div className="relative flex items-center justify-center p-8" style={{ height: wide && twoCols ? 440 : wide ? 340 : 290 }}>
        <motion.div
          key={shownPose}
          initial={reduced || !pose ? false : { opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", bounce: 0, duration: 0.45 }}
          className="w-full h-full"
          style={{ maxWidth: wide ? 420 : 300 }}
        >
          <BirdArt species={bird} pose={shownPose} layoutId={shared ? `art-${bird.slug}` : undefined} eager />
        </motion.div>
      </div>
      {hasArt && bothPoses && (
        <div className="absolute left-3 bottom-3 flex rounded-full p-0.5" style={{ background: "var(--paper-3)" }} role="radiogroup" aria-label="Pose">
          {(["perched", "flight"] as Pose[]).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={shownPose === p}
              aria-label={p === "perched" ? "Perched" : "In flight"}
              onClick={() => setPose(p)}
              className="pressable tap relative w-9 h-9 rounded-full flex items-center justify-center"
              style={{ color: shownPose === p ? "var(--paper)" : "var(--ink-2)" }}
            >
              {shownPose === p && <motion.span layoutId={`pose-pill-${slug}`} className="absolute inset-0 rounded-full" style={{ background: "var(--ink)" }} transition={{ type: "spring", bounce: 0, duration: 0.35 }} />}
              <span className="relative">
                {p === "perched" ? (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M9.5 2.5c-1.6 0-2.7 1.2-2.9 2.7L3 8.3l.7.9 3-1.4c.2.8.7 1.5 1.4 1.9L7 13.5h1.2l.8-3.4h.9l.8 3.4H12l-1.1-3.9c1.2-.6 1.9-1.8 1.9-3.2V5l1.4-.9-1.6-.5C12.2 2.9 11 2.5 9.5 2.5z" /></svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M8 9.2 1.5 4.6c1.9-.6 3.9-.2 5.4 1l1.1.9 1.1-.9c1.5-1.2 3.5-1.6 5.4-1L8 9.2zm0 1.6 2.6-1.9L8 13.5 5.4 8.9 8 10.8z" /></svg>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
      {media && (
        <div className="absolute right-4 bottom-4 flex gap-2">
          {[link("Wikipedia"), link("eBird")].filter(Boolean).map((l) => (
            <a key={l!.url} href={l!.url} target="_blank" rel="noreferrer" className="pressable tap inline-flex items-center justify-center text-xs px-3 py-1.5 rounded-full" style={{ background: "var(--paper-3)", color: "var(--ink-2)" }}>
              {l!.label} ↗
            </a>
          ))}
        </div>
      )}
    </div>
  );

  const title = (
    <div className="card p-5 sm:p-6">
      <h1 className="display" style={{ fontSize: wide ? "2.6rem" : "2rem" }}>{bird.com}</h1>
      <p className="italic mt-1" style={{ color: "var(--muted)" }}>{bird.sci}</p>
      {(bird.mass !== undefined || bird.iucn || bird.familyEn) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <StatusBadge code={bird.iucn} full />
          {bird.mass !== undefined && <span className="mono" style={{ color: "var(--muted)" }}>Weight <b style={{ color: "var(--ink)", textTransform: "none" }}>{fmtGrams(bird.mass)}</b></span>}
          {bird.familyEn && <span className="text-[13px]" style={{ color: "var(--muted)" }}>{[...new Set([bird.familyEn, bird.orderEn])].filter(Boolean).join(" · ")}</span>}
        </div>
      )}
      <p className="mt-4 text-sm tabular-nums" style={{ color: "var(--ink-soft)" }}>
        <b style={{ color: "var(--ink)" }}>{detail ? detail.total.toLocaleString() : seed?.n ?? "…"}</b> heard
        {detail?.first && (
          <>
            {" · "}
            first heard <b style={{ color: "var(--ink)" }}>{fmtLongDate(detail.first)}</b>
          </>
        )}
        {detail?.last && (
          <>
            {" · "}
            last heard <b style={{ color: "var(--ink)" }}>{relTime(detail.last)}</b>
          </>
        )}
      </p>
      {detail && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Stat label="Today" value={detail.today} />
          <Stat label="This week" value={detail.week} />
          <Stat label="Days heard" value={`${detail.daysHeard}/${detail.daysTotal}`} />
        </div>
      )}
      {detail && detail.corrections.length > 0 && (
        <div className="mt-4 pt-1 border-t hairline"><Corrections list={detail.corrections} /></div>
      )}
      {detail && <NotHeard sci={detail.sci} com={detail.com} heardOn={detail.heardOn} notHeardOn={detail.notHeardOn} blocked={detail.blocked} />}
    </div>
  );

  const about = (media?.wikipedia || detail) && (
    <Card title="About">
      {paragraphs.length ? (
        <div className="space-y-3 text-[15px] leading-relaxed" style={{ color: "var(--ink-2)", }}>
          {paragraphs.slice(0, 3).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      ) : (
        !media?.more && <p className="text-sm" style={{ color: "var(--ink-soft)" }}>{media ? "Nothing written about this bird yet." : "Looking it up…"}</p>
      )}
      {media?.more?.map((m) => (
        <div key={m.title} className="mt-4">
          <h3 className="text-[15px] font-bold" style={{ color: "var(--ink)" }}>{m.title}</h3>
          <p className="mt-1 text-[15px] leading-relaxed" style={{ color: "var(--ink-2)" }}>{m.text}</p>
        </div>
      ))}
      <dl className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-3 text-xs">
        {media?.facts?.found && <Fact label="Found in" value={media.facts.found[0].toUpperCase() + media.facts.found.slice(1)} wide />}
        {media?.facts?.habitat && <Fact label="Habitat" value={media.facts.habitat} />}
        {media?.facts?.eats && <Fact label="Eats" value={media.facts.eats} />}
        <Fact label="Family" value={media?.gbif?.family ?? "—"} />
        <Fact label="Genus" value={media?.gbif?.genus ?? genus} italic />
        <Fact label="Species" value={epithet || "—"} italic />
        <Fact label="Here" value={detail ? detail.rarity : "…"} />
      </dl>
      {media?.wikipedia && (
        <>
        <a href={media.wikipedia.url} target="_blank" rel="noreferrer" className="text-sm underline underline-offset-2 inline-block pt-3 pb-2 -mb-2">
          Read more on Wikipedia
        </a>
        <p className="text-xs mt-2" style={{ color: "var(--ink-soft)" }}>Text shortened from Wikipedia, CC BY-SA 4.0</p>
        </>
      )}
    </Card>
  );

  const bestRec = detail?.bestClip ?? null;
  const todayRec = detail?.todayClip ?? null;
  const recSure = (c: Clip) => (c.was ? `corrected from ${c.was}` : `${Math.round(c.conf * 100)}% sure`);
  const recSlot = (label: string) => (
    <p className="text-xs uppercase tracking-wide mb-1" style={{ color: "var(--ink-soft)" }}>{label}</p>
  );
  const recordings = (
    <Card title="Recordings" hint={detail?.clipCount ? `best of ${plural(detail.clipCount, "recording")}` : undefined}>
      <div className="space-y-4">
        <div>
          {recSlot(bestRec && todayRec?.url === bestRec.url ? "Best ever · heard today" : "Best ever")}
          {bestRec ? (
            <AudioPlayer src={bestRec.url} title={`Heard in the garden · ${fmtDateTime(bestRec.at)}`} credit={`Recorded by the frame · ${recSure(bestRec)}`} />
          ) : (
            <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
              {detail ? "No recording from the garden has been uploaded for this bird yet." : "Looking for recordings…"}
            </p>
          )}
        </div>
        {bestRec && todayRec?.url !== bestRec.url && (
          <div>
            {recSlot("Today's best")}
            {todayRec ? (
              <AudioPlayer src={todayRec.url} title={`Heard in the garden · ${fmtDateTime(todayRec.at)}`} credit={`Recorded by the frame · ${recSure(todayRec)}`} />
            ) : (
              <p className="text-sm" style={{ color: "var(--ink-soft)" }}>Not recorded today yet.</p>
            )}
          </div>
        )}
        {media?.call ? (
          <div>
            {recSlot("Reference")}
            <AudioPlayer src={media.call.url} title="What this bird sounds like" credit={media.call.credit} href={media.call.page} />
          </div>
        ) : (
          // no reference clip of our own (xeno-canto needs a key): point to the library instead
          media &&
          link("xeno-canto") && (
            <a className="tap inline-flex items-center gap-1 text-sm underline underline-offset-2" style={{ color: "var(--ink-2)" }} href={link("xeno-canto")!.url} target="_blank" rel="noreferrer">
              Hear more recordings of this bird on xeno-canto ↗
            </a>
          )
        )}
      </div>
    </Card>
  );

  const where = media && (media.gbif || media.rangeMap) && (
    <Card title="Where it lives" hint={media.gbif ? "East Africa" : undefined}>
      {media.gbif ? (
        <RangeMap taxonKey={media.gbif.key} station={station} name={bird.com} />
      ) : (
        <>
          <a href={media.rangeMap!.page} target="_blank" rel="noreferrer" className="block rounded-2xl overflow-hidden">
            <img src={media.rangeMap!.url} alt={`Range map of ${bird.com}`} className="w-full block" style={{ background: "#fff" }} loading="lazy" />
          </a>
          <p className="text-xs mt-1" style={{ color: "var(--ink-soft)" }}>Range map · {media.rangeMap!.credit}</p>
        </>
      )}
    </Card>
  );

  const charts = detail && (
    <>
      <Card title="When it calls" hint="Last 7 days, by hour">
        <Bars values={detail.hours} labels={detail.hours.map((_, h) => hourLabel(h))} tickEvery={6} ariaLabel={`${bird.com}: detections by hour of day over the last 7 days`} format={(v) => plural(v, "call")} />
      </Card>
      <Card title="Last 30 days">
        <Bars values={detail.days.map((d) => d.n)} labels={detail.days.map((d) => fmtDay(d.date))} tickEvery={7} ariaLabel={`${bird.com}: detections per day over the last 30 days`} format={(v) => plural(v, "call")} />
      </Card>
    </>
  );

  const elsewhere = media && (
    <Card title="Elsewhere">
      <ul className="divide-y hairline -mx-2">
        {media.links.map((l) => (
          <li key={l.url}>
            <a href={l.url} target="_blank" rel="noreferrer" className="flex items-center justify-between px-2 py-2.5 min-h-11 text-sm rounded-lg hover:bg-black/5 dark:hover:bg-white/5">
              <span>{l.label}</span>
              <span aria-hidden style={{ color: "var(--ink-soft)" }}>↗</span>
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );

  // Two columns only where there is room; a phone gets the single column below,
  // in reading order (the bird and its name first, links last), so screen
  // readers and the eye meet things in the same order.
  if (wide && twoCols) {
    return (
      <article className="grid gap-5 grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start px-4 pb-10 pt-2">
        <div className="min-w-0 space-y-5">
          {hero}
          {where}
          {elsewhere}
        </div>
        <div className="min-w-0 space-y-5">
          {title}
          {about}
          {recordings}
          {charts}
        </div>
      </article>
    );
  }
  return (
    <article className={`px-4 pb-10 ${wide ? "pt-2 space-y-5" : "pt-1 space-y-4"}`}>
      {hero}
      {title}
      {recordings}
      {about}
      {where}
      {charts}
      {elsewhere}
    </article>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl px-3 py-2 text-center" style={{ background: "var(--paper-3)" }}>
      <div className="display text-xl tabular-nums">{typeof value === "number" ? value.toLocaleString() : value}</div>
      <div className="eyebrow">{label}</div>
    </div>
  );
}

function Fact({ label, value, italic, wide }: { label: string; value: string; italic?: boolean; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-full" : undefined}>
      <dt style={{ color: "var(--ink-soft)" }}>{label}</dt>
      <dd className={`font-medium ${italic ? "italic" : ""}`} style={{ color: "var(--ink)", fontSize: "0.85rem" }}>{value}</dd>
    </div>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <h2 className="title text-xl">{title}</h2>
        {hint && <span className="text-xs" style={{ color: "var(--ink-soft)" }}>{hint}</span>}
      </div>
      {children}
    </section>
  );
}

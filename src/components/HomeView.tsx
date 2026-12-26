"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { RANGES, RANGE_LABEL, type DetectionsResponse, type Range, type SpeciesSummary } from "@/lib/model";
import { plural, relTime } from "@/lib/format";
import { Header } from "./Header";
import { Collage } from "./Collage";
import { BirdList } from "./BirdList";
import { BirdCard, STICKER_CREDIT, type CardTarget } from "./BirdCard";
import { BirdSheet } from "./BirdSheet";
import { Rhythm } from "./Rhythm";
import { ShareButton } from "./ShareButton";
import { Toolbar, type Taxa, type View, groupsOf } from "./Toolbar";
import { useDisplayPrefs, type SortKey } from "./prefs";
import { usePolling } from "./usePolling";
import { IUCN } from "./ui";

const sorters: Record<SortKey, (a: SpeciesSummary, b: SpeciesSummary) => number> = {
  newest: (a, b) => (b.since ?? b.first ?? "").localeCompare(a.since ?? a.first ?? ""),
  oldest: (a, b) => (a.since ?? a.first ?? "").localeCompare(b.since ?? b.first ?? ""),
  most: (a, b) => b.n - a.n,
  heaviest: (a, b) => (b.mass ?? -1) - (a.mass ?? -1),
  lightest: (a, b) => (a.mass ?? 1e9) - (b.mass ?? 1e9),
  taxonomic: (a, b) => (a.seq ?? 1e9) - (b.seq ?? 1e9),
  az: (a, b) => a.com.localeCompare(b.com),
};

const monthYear = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).toUpperCase();

export function HomeView() {
  const params = useSearchParams();
  const router = useRouter();
  const reduced = useReducedMotion();
  const range = (RANGES.includes(params.get("range") as Range) ? params.get("range") : "all") as Range;
  const view: View = params.get("view") === "list" ? "list" : "collage";
  const taxa: Taxa = { order: params.get("order"), family: params.get("family") };
  const selected = params.get("bird");

  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      const q = next.toString();
      router.replace(q ? `/?${q}` : "/", { scroll: false });
    },
    [params, router],
  );

  const [prefs, setPref] = useDisplayPrefs();
  const [statuses, setStatuses] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [card, setCard] = useState<CardTarget | null>(null);

  // usePolling keeps the last good answer while the next range loads, so birds move rather than vanish
  const { data, error, loading } = usePolling<DetectionsResponse>(`/api/detections?range=${range}`);
  const shown = useSample(data);

  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  // status and search narrow the pool; taxa then pick within it (and count from it)
  const pool = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (shown?.species ?? []).filter((s) => {
      if (statuses.length && !statuses.includes(s.iucn && IUCN[s.iucn] ? s.iucn : "NE")) return false;
      if (q && ![s.com, s.sci, s.familyEn, s.orderEn, s.family].some((v) => v?.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [shown, statuses, query]);
  const birds = useMemo(() => pool.filter((s) => (!taxa.order || s.order === taxa.order) && (!taxa.family || s.family === taxa.family)), [pool, taxa.order, taxa.family]);
  const sorted = useMemo(() => [...birds].sort((a, b) => sorters[prefs.sort](a, b) || a.rank - b.rank), [birds, prefs.sort]);

  const all = shown?.species ?? [];
  const orders = useMemo(() => groupsOf(birds, null).length, [birds]);
  const families = useMemo(() => new Set(birds.map((s) => s.family).filter(Boolean)).size, [birds]);
  const calls = birds.reduce((a, s) => a + s.n, 0);
  const firstDay = shown?.days?.[0]?.date;
  const filtered = birds.length !== all.length;
  const orderLabel = taxa.order ? (all.find((s) => s.order === taxa.order)?.orderEn ?? taxa.order) : null;
  const familyLabel = taxa.family ? (all.find((s) => s.family === taxa.family)?.familyEn ?? taxa.family) : null;
  const cardBird = card ? shown?.species.find((s) => s.slug === card.slug) : undefined;
  const seed = useMemo(() => shown?.species.find((s) => s.slug === selected), [shown, selected]);

  const select = useCallback((slug: string, rect: DOMRect) => setCard((c) => (c?.slug === slug ? null : { slug, rect })), []);
  const closeCard = useCallback(() => setCard(null), []);
  const openBird = useCallback(
    (slug: string) => {
      setCard(null);
      setParams({ bird: slug });
    },
    [setParams],
  );

  return (
    <>
      <Header />
      <main id="main" className="relative mx-auto w-full max-w-[1180px] safe-x pb-10 flex-1">
        {/* hero */}
        <section className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pt-9 sm:pt-12 pb-6">
          <div className="min-w-0">
            <h1 className="display text-[2.6rem] sm:text-[3.4rem]">Birds in the garden</h1>
            <p className="mono mt-3" style={{ color: "var(--muted)" }}>
              {shown ? (
                <>
                  {RANGE_LABEL[range]} · {filtered ? `${birds.length} of ${plural(all.length, "species", "species")}` : plural(birds.length, "species", "species")} · {plural(orders, "order")} ·{" "}
                  {plural(families, "family", "families")} · {plural(calls, "call")}
                  {firstDay && range === "all" ? ` · since ${monthYear(firstDay)}` : ""}
                  {shown.lastHeard ? ` · last heard ${relTime(shown.lastHeard)}` : ""}
                </>
              ) : error ? (
                "Could not reach the station"
              ) : (
                "Listening…"
              )}
              {shown?.demo && <span style={{ color: "var(--accent)" }}> · demo data</span>}
            </p>
          </div>
          <ShareButton />
        </section>

        {/* toolbar */}
        <div className="sticky top-[60px] z-20 -mx-2 px-2 pt-1 pb-2" style={{ background: "linear-gradient(var(--paper) 75%, transparent)" }}>
          <Toolbar
            view={view}
            onView={(v) => setParams({ view: v === "collage" ? null : v })}
            prefs={prefs}
            setPref={setPref}
            taxa={taxa}
            onTaxa={(t) => setParams({ order: t.order, family: t.family })}
            pool={pool}
            range={range}
            onRange={(r) => setParams({ range: r === "all" ? null : r })}
            days={shown?.days ?? []}
            statuses={statuses}
            onStatuses={setStatuses}
            query={query}
            onQuery={setQuery}
          />
        </div>

        {/* where you are */}
        {(taxa.order || range !== "all" || statuses.length > 0) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] px-1 pt-1 pb-2">
            <button type="button" className="hover:underline" style={{ color: "var(--muted)" }} onClick={() => setParams({ order: null, family: null })}>
              All birds
            </button>
            {orderLabel && (
              <>
                <span style={{ color: "var(--faint)" }}>/</span>
                <button type="button" className="hover:underline" style={{ color: familyLabel ? "var(--muted)" : "var(--accent)" }} onClick={() => setParams({ family: null })}>
                  {orderLabel}
                </button>
              </>
            )}
            {familyLabel && (
              <>
                <span style={{ color: "var(--faint)" }}>/</span>
                <span style={{ color: "var(--accent)" }}>{familyLabel}</span>
              </>
            )}
            {range !== "all" && <Pill onClear={() => setParams({ range: null })}>{RANGE_LABEL[range]}</Pill>}
            {statuses.map((c) => (
              <Pill key={c} onClear={() => setStatuses(statuses.filter((s) => s !== c))}>{IUCN[c].label}</Pill>
            ))}
          </div>
        )}

        {/* birds */}
        {shown && birds.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center text-center py-24 px-6">
            <p className="title text-2xl">{all.length ? "No birds match." : "Listening for birds…"}</p>
            <p className="mt-2 text-[15px] max-w-sm" style={{ color: "var(--muted)" }}>
              {all.length
                ? "Try another group, status or search."
                : range === "today"
                  ? "Nothing has called yet today. Try a longer range, or come back after dawn."
                  : "No birds were heard in this range."}
            </p>
          </div>
        )}
        {!shown && !error && <div className="h-[420px]" aria-busy="true" />}
        {shown && birds.length > 0 && (
          <div className="pt-2">
            {view === "collage" ? (
              <>
                <Collage species={birds} arrangement={prefs.arrangement} trueSize={prefs.trueSize} sciNames={prefs.sciNames} selected={card?.slug ?? null} onSelect={select} />
                <motion.div
                  key={birds.length}
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", bounce: 0, duration: 0.5 }}
                  className="text-center mt-6 mb-2"
                >
                  <div className="display tabular-nums" style={{ fontSize: "clamp(4rem, 12vw, 8.5rem)", letterSpacing: "-0.04em", lineHeight: 0.9 }}>
                    {birds.length.toLocaleString()}
                  </div>
                  <div className="mono mt-2" style={{ color: "var(--muted)" }}>
                    {birds.length === 1 ? "species" : "species"} heard · {RANGE_LABEL[range]}
                  </div>
                </motion.div>
              </>
            ) : (
              <BirdList species={sorted} sciNames={prefs.sciNames} selected={card?.slug ?? null} onSelect={select} />
            )}
          </div>
        )}

        {shown?.rhythm && (
          <section className="card mt-10 p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 mb-2">
              <h2 className="title text-lg">Today&apos;s rhythm</h2>
              <span className="mono" style={{ color: "var(--muted)" }}>Calls per hour</span>
            </div>
            <Rhythm data={shown.rhythm} />
          </section>
        )}

        <footer className="mt-10 pt-5 border-t hairline text-[12px] leading-relaxed flex flex-wrap gap-x-6 gap-y-1" style={{ color: "var(--muted)" }}>
          <span>
            Bird stickers:{" "}
            <a href={STICKER_CREDIT} target="_blank" rel="noreferrer" className="underline underline-offset-2 inline-block py-3 -my-3">
              huashu-bird-sticker by Huashu
            </a>
            , CC BY 4.0
          </span>
          <span>Names and families: IOC World Bird List · Weights: AVONET · Status: BirdLife / IUCN Red List</span>
          <span>Calls identified by BirdNET</span>
        </footer>
      </main>

      <BirdCard bird={cardBird} target={card} sciNames={prefs.sciNames} onClose={closeCard} onOpen={openBird} />
      <BirdSheet slug={selected} seed={seed} onClose={() => setParams({ bird: null })} />
    </>
  );
}

function Pill({ children, onClear }: { children: React.ReactNode; onClear: () => void }) {
  return (
    <button type="button" onClick={onClear} className="chip tap !h-7 ml-1" aria-label={`Remove filter: ${children}`}>
      {children} <span aria-hidden style={{ color: "var(--muted)" }}>×</span>
    </button>
  );
}

/**
 * Development only: `?sample=1` swaps in every species from the Uganda list
 * with made-up counts, to see how the collage packs a long life list.
 */
function useSample(data: DetectionsResponse | null): DetectionsResponse | null {
  const params = useSearchParams();
  const want = process.env.NODE_ENV === "development" ? params.get("sample") : null;
  const [sample, setSample] = useState<DetectionsResponse | null>(null);
  useEffect(() => {
    if (!want || !data) return;
    import("@/lib/species").then(({ allSpecies, traitsOf }) => {
      const n = Math.min(allSpecies.length, Number(want) > 1 ? Number(want) : allSpecies.length);
      const now = Date.now();
      const species: SpeciesSummary[] = allSpecies.slice(0, n).map((s, i) => {
        const r = ((i * 2654435761) % 1000) / 1000;
        const first = new Date(now - r * 400 * 86400e3).toISOString();
        return { ...traitsOf(s), sci: s.sci, com: s.com, slug: s.slug, rank: s.rank, art: s.art, n: Math.max(1, Math.round(Math.pow(1 - r, 4) * 400)), first, last: first, since: first, hours: [], best: 0.9 };
      });
      setSample({ ...data, species, totals: { species: species.length, detections: species.reduce((a, s) => a + s.n, 0) } });
    });
  }, [want, data]);
  return want ? sample : data;
}

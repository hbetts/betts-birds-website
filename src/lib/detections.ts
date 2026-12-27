import { getJSON, putJSON, listKeys, listSizes, deleteKeys, clearMemo } from "./store";
import type {
  CorrectionsFile,
  DayFile,
  Rhythm,
  Detection,
  DetectionsResponse,
  IndexFile,
  NotHeardFile,
  Range,
  SpeciesDetail,
  Clip,
  SpeciesSummary,
  StatsResponse,
  MatchesResponse,
  StationDay,
  Traits,
} from "./model";
import { dayKey, lastDays, localToMs, hourOf } from "./time";
import { describe, traitsOf } from "./species";
import { correct, corrected, listCorrections, realBird, wrongNames } from "./corrections";
import { STATION_TZ, MAX_RECORDINGS_MB } from "./config";
import { DEFAULT_RULES, passes, readRules, sameRules, type Rules } from "./rules";
import rareList from "@/data/rare.json";

export const INDEX_KEY = "index.json";
export const NOT_HEARD_KEY = "not-heard.json";
export const RULES_KEY = "rules.json";
export const CORRECTIONS_KEY = "corrections.json";
export const dayPath = (date: string) => `days/${date}.json`;

const rare = new Set(rareList as string[]);

const emptyIndex = (): IndexFile => ({ updated: new Date(0).toISOString(), days: {}, daily: {}, species: {} });

export async function loadIndex(fresh = false): Promise<IndexFile> {
  return (await getJSON<IndexFile>(INDEX_KEY, { fresh })) ?? emptyIndex();
}

export async function loadDays(dates: string[]): Promise<DayFile[]> {
  const [files, marks] = await Promise.all([Promise.all(dates.map((d) => getJSON<DayFile>(dayPath(d)))), loadMarks()]);
  return files.filter((f): f is DayFile => !!f).map((f) => ({ ...f, detections: heardIn(f, marks) }));
}

/** Everything people have set that decides what a day shows. */
type Marks = { notHeard: NotHeardFile; corrections: CorrectionsFile; rules: Rules };

async function loadMarks(fresh = false): Promise<Marks> {
  const [notHeard, corrections, rules] = await Promise.all([loadNotHeard(fresh), loadCorrections(fresh), loadRules(fresh)]);
  return { notHeard, corrections, rules };
}

export async function loadCorrections(fresh = false): Promise<CorrectionsFile> {
  return (await getJSON<CorrectionsFile>(CORRECTIONS_KEY, { fresh })) ?? {};
}

export async function loadRules(fresh = false): Promise<Rules> {
  return readRules(await getJSON<Rules>(RULES_KEY, { fresh })) ?? DEFAULT_RULES;
}

export async function loadNotHeard(fresh = false): Promise<NotHeardFile> {
  return (await getJSON<NotHeardFile>(NOT_HEARD_KEY, { fresh })) ?? {};
}

export const isNotHeard = (file: NotHeardFile, sci: string, date: string) => !!file[sci]?.always || !!file[sci]?.days[date];

/** Birds never to be shown. */
const blockedIn = (file: NotHeardFile) => Object.keys(file).filter((sci) => file[sci].always).sort();

/**
 * Sent to Bird Frame with every answer. `blocked`: names to keep off the frame, today's wrong
 * names among them, so a frame that can't yet follow `corrected` at least doesn't show the
 * wrong bird. `corrected`: BirdNET's name -> the real bird; one that follows it renames first,
 * then leaves out the birds still on `blocked`.
 */
export async function forFrame() {
  // read afresh: servers holding older copies would have the frame redraw a bird on and off
  const [notHeard, corrections] = await Promise.all([loadNotHeard(true), loadCorrections(true)]);
  const wrong = wrongNames(corrections, dayKey());
  return { blocked: [...new Set([...blockedIn(notHeard), ...Object.keys(wrong)])].sort(), corrected: wrong };
}

function bySpecies(detections: Detection[]): Map<string, Detection[]> {
  const out = new Map<string, Detection[]>();
  for (const d of detections) {
    const calls = out.get(d.sci);
    if (calls) calls.push(d);
    else out.set(d.sci, [d]);
  }
  return out;
}

/**
 * A day's calls of the birds sure enough to show, under their corrected names, without
 * those marked "not heard" that day. How sure is judged on the name BirdNET gave: that is
 * the match its certainties are about.
 */
function heardIn(day: { date: string; detections: Detection[] }, { notHeard, corrections, rules }: Marks): Detection[] {
  const show = new Set<string>(); // BirdNET's names
  for (const [sci, calls] of bySpecies(day.detections)) {
    if (!isNotHeard(notHeard, realBird(corrections, sci, day.date), day.date) && passes(calls.map((d) => d.conf), rare.has(sci), rules)) show.add(sci);
  }
  return corrected({ date: day.date, detections: day.detections.filter((d) => show.has(d.sci)) }, corrections);
}

/** Put one day's shown calls into the index (call sumTotals once all days are in). */
function indexDay(index: IndexFile, date: string, dets: Detection[]) {
  const perSpecies: Record<string, number> = {};
  for (const d of dets) perSpecies[d.sci] = (perSpecies[d.sci] ?? 0) + 1;
  index.daily[date] = perSpecies;
  index.days[date] = { n: dets.length, species: Object.keys(perSpecies).length };

  // first/last timestamps for the species heard this day
  for (const d of dets) {
    const stamp = `${date} ${d.t}`;
    const s = index.species[d.sci] ?? { com: d.com, first: stamp, last: stamp, total: 0 };
    if (stamp < s.first) s.first = stamp;
    if (stamp > s.last) s.last = stamp;
    s.com = d.com || s.com;
    index.species[d.sci] = s;
  }
}

/** The index made again from every stored day, under these marks and rules. */
async function rebuildIndex(old: IndexFile, marks: Marks): Promise<IndexFile> {
  const index: IndexFile = { ...old, updated: new Date().toISOString(), days: {}, daily: {}, species: {}, rules: marks.rules };
  const keys = (await listKeys("days/")).sort();
  for (let i = 0; i < keys.length; i += 40) {
    const files = await Promise.all(keys.slice(i, i + 40).map((k) => getJSON<DayFile>(k, { fresh: true })));
    for (const f of files) if (f) indexDay(index, f.date, heardIn(f, marks));
  }
  sumTotals(index);
  return index;
}

/** Change what the site shows, on every day so far as well as from now on. */
export async function saveRules(rules: Rules): Promise<void> {
  await putJSON(RULES_KEY, rules);
  const [index, marks] = await Promise.all([loadIndex(true), loadMarks(true)]);
  await putJSON(INDEX_KEY, await rebuildIndex(index, { ...marks, rules }));
}

/** Totals always derive from the per-day table so they stay consistent. */
function sumTotals(index: IndexFile) {
  for (const s of Object.values(index.species)) s.total = 0;
  for (const perSpecies of Object.values(index.daily)) {
    for (const [sci, n] of Object.entries(perSpecies)) {
      if (index.species[sci]) index.species[sci].total += n;
    }
  }
  for (const [sci, s] of Object.entries(index.species)) if (s.total === 0) delete index.species[sci];
}

/**
 * Mark a bird as a false match on these days, or (heard = true) put it back.
 * Days on which the station never sent the bird are ignored. Returns the days changed.
 */
export async function markNotHeard(sci: string, dates: string[], heard: boolean): Promise<string[]> {
  const { corrections, rules, ...old } = await loadMarks(true);
  const notHeard = structuredClone(old.notHeard);
  const files = (await Promise.all([...new Set(dates)].map((d) => getJSON<DayFile>(dayPath(d), { fresh: true })))).map((f) => f && { ...f, named: corrected(f, corrections) }).filter(
    (f): f is DayFile & { named: Detection[] } => !!f?.named.some((d) => d.sci === sci) && !!notHeard[sci]?.days[f.date] === heard,
  );
  if (!files.length) return [];
  const now = new Date().toISOString();
  const entry = (notHeard[sci] ??= { com: files[0].named.find((d) => d.sci === sci)!.com, days: {} });
  for (const f of files) {
    if (heard) delete entry.days[f.date];
    else entry.days[f.date] = now;
  }
  if (!Object.keys(entry.days).length && !entry.always) delete notHeard[sci];
  await putJSON(NOT_HEARD_KEY, notHeard);

  const index = structuredClone(await loadIndex(true));
  for (const f of files) {
    const per = { ...(index.daily[f.date] ?? {}) };
    const n = heardIn(f, { notHeard, corrections, rules }).filter((d) => d.sci === sci).length; // 0 if marked, or too unsure
    if (n) per[sci] = n;
    else delete per[sci];
    index.daily[f.date] = per;
    index.days[f.date] = { n: Object.values(per).reduce((a, n) => a + n, 0), species: Object.keys(per).length };
  }
  // first and last heard come from the days that still count
  const left = Object.keys(index.daily).filter((d) => index.daily[d][sci] > 0).sort();
  delete index.species[sci];
  if (left.length) {
    const calls = async (date: string) => {
      const day = await getJSON<DayFile>(dayPath(date));
      return day ? heardIn(day, { notHeard, corrections, rules }).filter((d) => d.sci === sci) : [];
    };
    const [a, b] = await Promise.all([calls(left[0]), calls(left[left.length - 1])]);
    index.species[sci] = {
      com: b.at(-1)?.com ?? entry.com,
      first: `${left[0]} ${a[0]?.t ?? "00:00:00"}`,
      last: `${left[left.length - 1]} ${b.at(-1)?.t ?? "00:00:00"}`,
      total: 0,
    };
  }
  sumTotals(index);
  index.updated = now;
  await putJSON(INDEX_KEY, index);
  return files.map((f) => f.date);
}

/** Never show a bird again, past days included, or (blocked = false) let it back. Its days marked "not heard" stay marked. */
export async function setBlocked(sci: string, blocked: boolean): Promise<void> {
  const notHeard = structuredClone(await loadNotHeard(true));
  if (!!notHeard[sci]?.always === blocked) return;
  if (blocked) (notHeard[sci] ??= { com: describe(sci).com, days: {} }).always = new Date().toISOString();
  else {
    delete notHeard[sci].always;
    if (!Object.keys(notHeard[sci].days).length) delete notHeard[sci];
  }
  await putJSON(NOT_HEARD_KEY, notHeard);
  const [index, marks] = await Promise.all([loadIndex(true), loadMarks(true)]);
  await putJSON(INDEX_KEY, await rebuildIndex(index, { ...marks, notHeard }));
}

async function saveCorrections(corrections: CorrectionsFile) {
  await putJSON(CORRECTIONS_KEY, corrections);
  const [index, marks] = await Promise.all([loadIndex(true), loadMarks(true)]);
  await putJSON(INDEX_KEY, await rebuildIndex(index, { ...marks, corrections }));
}

/** What the site calls `sci` was really `to`: on these days, or (dates = null) every day, past and to come. */
export async function correctBird(sci: string, to: string, dates: string[] | null): Promise<void> {
  const old = await loadCorrections(true);
  const keys = dates ? [...new Set(dates)].map(dayPath) : await listKeys("days/");
  const heard = new Map<string, Set<string>>();
  for (let i = 0; i < keys.length; i += 40) {
    for (const f of await Promise.all(keys.slice(i, i + 40).map((k) => getJSON<DayFile>(k, { fresh: true })))) {
      if (f) heard.set(f.date, new Set(f.detections.map((d) => d.sci)));
    }
  }
  await saveCorrections(correct(old, sci, to, dates, heard));
}

/** Believe BirdNET again whenever it says `sci`, on every day. */
export async function undoCorrection(sci: string): Promise<void> {
  const { [sci]: gone, ...rest } = await loadCorrections(true);
  if (gone) await saveCorrections(rest);
}

/** Replace one or more whole days and rebuild the index entries they touch. */
export async function storeDays(
  days: StationDay[],
  meta: { demo?: boolean; station?: IndexFile["station"] },
): Promise<IndexFile> {
  const now = new Date().toISOString();
  let index = await loadIndex(true);

  // A real station replacing demo data starts from a clean slate.
  if (index.demo && !meta.demo) {
    await wipeAll();
    index = emptyIndex();
  }
  const marks = await loadMarks(true);

  for (const day of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) continue;
    const all = [...day.detections, ...(day.maybe ?? [])]
      .filter((d) => d && typeof d.sci === "string" && typeof d.t === "string")
      .map((d) => ({ t: d.t, sci: d.sci, com: d.com ?? d.sci, conf: Number(d.conf) || 0, ...(d.file ? { file: d.file } : {}), ...(d.clip ? { clip: d.clip } : {}) }))
      .sort((a, b) => a.t.localeCompare(b.t));
    await putJSON(dayPath(day.date), { date: day.date, detections: all, updated: now, ...(day.maybe ? { all: true } : {}) } satisfies DayFile);
    indexDay(index, day.date, heardIn({ date: day.date, detections: all }, marks));
  }

  sumTotals(index);
  // counted under other rules (they changed while a post was being stored): count every day again
  if (!index.rules || !sameRules(index.rules, marks.rules)) index = await rebuildIndex(index, marks);

  index.updated = now;
  index.demo = !!meta.demo;
  // index.json sits in a public bucket, so store only the rounded spot the site shows anyway
  if (meta.station) index.station = publicStation(meta.station);
  await putJSON(INDEX_KEY, index);
  return index;
}

export async function wipeAll(): Promise<number> {
  const keys = [
    ...(await listKeys("days/")),
    ...(await listKeys("clips/")),
    ...(await listKeys("index.json")),
    ...(await listKeys(NOT_HEARD_KEY)),
    ...(await listKeys(CORRECTIONS_KEY)),
  ];
  await deleteKeys(keys);
  clearMemo();
  return keys.length;
}

/**
 * Keep recordings under MAX_RECORDINGS_MB by deleting the oldest days' first, and take
 * their links out of those days so the site doesn't offer a recording that is gone.
 * Today and yesterday are never touched: the station still holds and re-sends them.
 */
export async function trimRecordings(): Promise<number> {
  const files = (await listSizes("clips/")).sort((a, b) => a.key.localeCompare(b.key)); // clips/<date>/… = oldest first
  let total = files.reduce((n, f) => n + f.size, 0);
  const max = MAX_RECORDINGS_MB * 1024 * 1024;
  if (total <= max) return 0;
  const keep = new Set(lastDays(2, dayKey()));
  const gone: string[] = [];
  for (const f of files) {
    if (total <= max) break;
    if (keep.has(f.key.split("/")[1])) continue;
    gone.push(f.key);
    total -= f.size;
  }
  if (!gone.length) return 0;
  await deleteKeys(gone);
  const byDate = new Map<string, Set<string>>();
  for (const k of gone) {
    const date = k.split("/")[1];
    byDate.set(date, (byDate.get(date) ?? new Set()).add(k));
  }
  for (const [date, keys] of byDate) {
    const day = await getJSON<DayFile>(dayPath(date), { fresh: true });
    if (!day) continue;
    const isGone = (url: string) => [...keys].some((k) => url.split("?")[0].endsWith(`/${k}`));
    let changed = false;
    for (const d of day.detections) {
      if (d.clip && isGone(d.clip)) {
        delete d.clip;
        changed = true;
      }
    }
    if (changed) await putJSON(dayPath(date), day);
  }
  return gone.length;
}

// ---------------------------------------------------------------- aggregation

type Acc = {
  n: number;
  first: number | null;
  last: number | null;
  hours: number[];
  best: number;
  clip?: string;
  clipAt?: number;
  com: string;
};

function accumulate(acc: Map<string, Acc>, date: string, d: Detection, sinceMs: number | null) {
  const ms = localToMs(date, d.t);
  if (sinceMs !== null && ms < sinceMs) return;
  const a: Acc = acc.get(d.sci) ?? { n: 0, first: null, last: null, hours: new Array(24).fill(0), best: 0, com: d.com };
  a.n += 1;
  a.first = a.first === null ? ms : Math.min(a.first, ms);
  a.last = a.last === null ? ms : Math.max(a.last, ms);
  a.hours[hourOf(d.t)] += 1;
  a.best = Math.max(a.best, d.conf);
  if (d.clip && (a.clipAt === undefined || ms > a.clipAt)) {
    a.clip = d.clip;
    a.clipAt = ms;
  }
  acc.set(d.sci, a);
}

function toSummary(sci: string, a: Acc): SpeciesSummary {
  const info = describe(sci, a.com);
  return {
    ...traitsOf(info),
    sci,
    com: info.com,
    slug: info.slug,
    rank: info.rank,
    art: info.art,
    n: a.n,
    first: a.first === null ? null : new Date(a.first).toISOString(),
    last: a.last === null ? null : new Date(a.last).toISOString(),
    hours: a.hours,
    best: Math.round(a.best * 1000) / 1000,
    ...(a.clip ? { clip: a.clip } : {}),
  };
}

const BUCKETS = 48;

/** Minutes since midnight at the station. */
function stationMinute(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: STATION_TZ, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value) || 0;
  return get("hour") * 60 + get("minute");
}

const bucketOf = (t: string) => Math.min(BUCKETS - 1, Math.floor(((Number(t.slice(0, 2)) || 0) * 60 + (Number(t.slice(3, 5)) || 0)) / (1440 / BUCKETS)));

export async function rhythmFor(now = new Date()): Promise<Rhythm> {
  const today = dayKey(now);
  const dates = lastDays(8, today);
  const files = await loadDays(dates);
  const todayB = new Array(BUCKETS).fill(0);
  const weekB = new Array(BUCKETS).fill(0);
  for (const f of files) {
    const target = f.date === today ? todayB : weekB;
    for (const d of f.detections) target[bucketOf(d.t)] += 1;
  }
  // averaged over the days there are, so a new station's first week isn't diluted by days before it
  const past = Math.max(1, files.filter((f) => f.date !== today).length);
  return { today: todayB, week: weekB.map((n) => n / past), nowMinute: stationMinute(now), buckets: BUCKETS };
}

export async function detectionsFor(range: Range): Promise<DetectionsResponse> {
  const now = new Date();
  const today = dayKey(now);
  const index = await loadIndex();
  const rhythm = await rhythmFor(now);
  const acc = new Map<string, Acc>();

  if (range === "today" || range === "24h" || range === "week") {
    const dates = range === "today" ? [today] : range === "24h" ? lastDays(2, today) : lastDays(7, today);
    const since = range === "24h" ? now.getTime() - 24 * 3600 * 1000 : null;
    for (const day of await loadDays(dates)) for (const d of day.detections) accumulate(acc, day.date, d, since);
  } else {
    const dates = range === "month" ? new Set(lastDays(30, today)) : null;
    for (const [date, perSpecies] of Object.entries(index.daily)) {
      if (dates && !dates.has(date)) continue;
      for (const [sci, n] of Object.entries(perSpecies)) {
        const s = index.species[sci];
        const a: Acc = acc.get(sci) ?? { n: 0, first: null, last: null, hours: new Array(24).fill(0), best: 0, com: s?.com ?? sci };
        a.n += n;
        const dayStart = localToMs(date, "00:00:00");
        a.first = a.first === null ? dayStart : Math.min(a.first, dayStart);
        a.last = a.last === null ? dayStart : Math.max(a.last, dayStart);
        acc.set(sci, a);
      }
    }
    // precise first/last and hour rhythm where the detail exists
    for (const [sci, a] of acc) {
      const s = index.species[sci];
      if (!s) continue;
      const [fd, ft] = s.first.split(" ");
      const [ld, lt] = s.last.split(" ");
      if (range === "all") {
        a.first = localToMs(fd, ft);
        a.last = localToMs(ld, lt);
      } else if (a.last !== null && ld >= dayKey(new Date(a.last))) {
        a.last = Math.max(a.last, localToMs(ld, lt) <= now.getTime() ? localToMs(ld, lt) : a.last);
      }
    }
    for (const day of await loadDays(lastDays(7, today))) {
      for (const d of day.detections) {
        const a = acc.get(d.sci);
        if (!a) continue;
        a.hours[hourOf(d.t)] += 1;
        a.best = Math.max(a.best, d.conf);
        const ms = localToMs(day.date, d.t);
        if (d.clip && (a.clipAt === undefined || ms > a.clipAt)) {
          a.clip = d.clip;
          a.clipAt = ms;
        }
      }
    }
  }

  const species = [...acc.entries()]
    .map(([sci, a]) => {
      const sum = toSummary(sci, a);
      const ever = index.species[sci]?.first;
      if (ever) {
        const [d, t] = ever.split(" ");
        sum.since = new Date(localToMs(d, t)).toISOString();
      }
      return sum;
    })
    .sort((x, y) => y.n - x.n || x.rank - y.rank);
  const lastHeard = species.reduce<string | null>((m, s) => (s.last && (!m || s.last > m) ? s.last : m), null);
  return {
    range,
    rhythm,
    now: now.toISOString(),
    tz: STATION_TZ,
    demo: !!index.demo,
    lastHeard,
    totals: { detections: species.reduce((n, s) => n + s.n, 0), species: species.length },
    species,
    days: Object.entries(index.days)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, v]) => ({ date, n: v.n })),
  };
}

export async function statsFor(): Promise<StatsResponse> {
  const now = new Date();
  const today = dayKey(now);
  const index = await loadIndex();
  const week = lastDays(7, today);
  const weekFiles = await loadDays(week);

  const hours = new Array(24).fill(0);
  const topMap = new Map<string, { com: string; n: number }>();
  for (const day of weekFiles) {
    for (const d of day.detections) {
      hours[hourOf(d.t)] += 1;
      const t = topMap.get(d.sci) ?? { com: d.com, n: 0 };
      t.n += 1;
      topMap.set(d.sci, t);
    }
  }
  const weekSet = new Set(week);
  const weekDet = Object.entries(index.days).filter(([d]) => weekSet.has(d)).reduce((n, [, v]) => n + v.n, 0);
  const weekSpecies = new Set<string>();
  for (const d of week) for (const sci of Object.keys(index.daily[d] ?? {})) weekSpecies.add(sci);
  const weekStart = `${week[0]} 00:00:00`;
  const newThisWeek = Object.entries(index.species)
    .filter(([, s]) => s.first >= weekStart)
    .sort((a, b) => b[1].first.localeCompare(a[1].first))
    .map(([sci, s]) => ({ ...describe(sci, s.com), first: s.first }))
    .map(({ sci, com, slug, art, first }) => ({ sci, com, slug, art, first }));

  const days = lastDays(30, today).map((date) => ({
    date,
    detections: index.days[date]?.n ?? 0,
    species: index.days[date]?.species ?? 0,
  }));
  const allDays = Object.keys(index.days).sort();
  const busiest = hours.some((h) => h > 0) ? hours.indexOf(Math.max(...hours)) : null;

  return {
    now: now.toISOString(),
    tz: STATION_TZ,
    demo: !!index.demo,
    firstDay: allDays[0] ?? null,
    today: { detections: index.days[today]?.n ?? 0, species: index.days[today]?.species ?? 0 },
    week: { detections: weekDet, species: weekSpecies.size, newSpecies: newThisWeek.length },
    allTime: {
      detections: Object.values(index.days).reduce((n, v) => n + v.n, 0),
      species: Object.keys(index.species).length,
    },
    busiestHour: busiest,
    hours,
    rhythm: await rhythmFor(now),
    days,
    topWeek: [...topMap.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 10)
      .map(([sci, t]) => {
        const i = describe(sci, t.com);
        return { sci, com: i.com, slug: i.slug, n: t.n, art: i.art };
      }),
    newThisWeek,
    notHeard: Object.entries(await loadNotHeard())
      .filter(([, e]) => Object.keys(e.days).length) // birds only blocked are listed on the Settings page
      .map(([sci, e]) => {
        const i = describe(sci, e.com);
        return { sci, com: i.com, slug: i.slug, art: i.art, dates: Object.keys(e.days).sort(), marked: Object.values(e.days).sort().at(-1) ?? "" };
      })
      .sort((a, b) => b.marked.localeCompare(a.marked))
      .map(({ sci, com, slug, art, dates }) => ({ sci, com, slug, art, dates })),
    lifeList: Object.entries(index.species)
      .sort((a, b) => a[1].first.localeCompare(b[1].first))
      .map(([sci, s]) => {
        const i = describe(sci, s.com);
        return { sci, com: i.com, slug: i.slug, first: s.first, total: s.total, art: i.art };
      }),
  };
}

/** Every match the station sent for a day, with what the Settings page needs to explain it. */
export async function matchesFor(date: string): Promise<MatchesResponse> {
  const [day, index, { notHeard, corrections, rules }] = await Promise.all([getJSON<DayFile>(dayPath(date)), loadIndex(), loadMarks()]);
  return {
    date,
    today: dayKey(),
    dates: Object.keys(index.days).sort().reverse(),
    all: !!day?.all,
    rules,
    blocked: blockedIn(notHeard)
      .map((sci) => describe(sci, notHeard[sci].com))
      .map(({ sci, com, slug, art }) => ({ sci, com, slug, art }))
      .sort((a, b) => a.com.localeCompare(b.com)),
    corrections: listCorrections(corrections),
    birds: [...bySpecies(day?.detections ?? [])]
      .map(([sci, calls]) => {
        const i = describe(sci, calls[0].com);
        const real = realBird(corrections, sci, date);
        const r = describe(real);
        return {
          sci,
          com: i.com,
          slug: i.slug,
          art: i.art,
          rare: rare.has(sci),
          notHeard: isNotHeard(notHeard, real, date),
          ...(real !== sci ? { really: { com: r.com, slug: r.slug } } : {}),
          blocked: !!notHeard[real]?.always,
          calls: calls.map(({ t, conf }) => ({ t, conf })).reverse(),
        };
      })
      .filter((b) => b.art.perched || b.art.flight), // no sticker: the bird isn't shown anywhere
  };
}

/** May this bird (by BirdNET's name) be on the Live page? `best`: its highest certainty in the last hour. */
export async function shownLive(): Promise<(sci: string, date: string, best: number) => boolean> {
  const [index, corrections, rules] = await Promise.all([loadIndex(), loadCorrections(), loadRules()]);
  return (sci, date, best) => !!index.daily[date]?.[realBird(corrections, sci, date)] || passes([best], rare.has(sci), rules);
}

export async function speciesDetail(slug: string): Promise<SpeciesDetail | null> {
  const index = await loadIndex();
  const entry = Object.entries(index.species).find(([sci, s]) => describe(sci, s.com).slug === slug);
  const info = entry ? describe(entry[0], entry[1].com) : (await import("./species")).speciesBySlug(slug);
  if (!info) return null;
  const sci = info.sci;
  const today = dayKey();
  const week = lastDays(7, today);
  const hours = new Array(24).fill(0);
  const clips: (Clip & { date: string })[] = [];
  let weekN = 0;
  // Recordings can be on any day the bird was heard, not only this week.
  const inWeek = new Set(week);
  const heardOn = Object.entries(index.daily).filter(([, per]) => (per[sci] ?? 0) > 0).map(([date]) => date).sort();
  const marks = (await loadNotHeard())[sci];
  const notHeardOn = Object.keys(marks?.days ?? {}).sort();
  for (const day of await loadDays([...new Set([...week, ...heardOn])])) {
    for (const d of day.detections) {
      if (d.sci !== sci) continue;
      if (inWeek.has(day.date)) {
        weekN += 1;
        hours[hourOf(d.t)] += 1;
      }
      if (d.clip) clips.push({ url: d.clip, at: new Date(localToMs(day.date, d.t)).toISOString(), conf: d.conf, date: day.date, ...(d.was ? { was: describe(d.was).com } : {}) });
    }
  }
  // most confident first; newest wins a tie
  clips.sort((a, b) => b.conf - a.conf || b.at.localeCompare(a.at));
  const plain = (c: (typeof clips)[number] | undefined): Clip | null => (c ? { url: c.url, at: c.at, conf: c.conf, ...(c.was ? { was: c.was } : {}) } : null);
  const s = index.species[sci];
  const daysTotal = Object.keys(index.days).length;
  const daysHeard = heardOn.length;
  const share = daysTotal ? daysHeard / daysTotal : 0;
  const rarity = share >= 0.5 ? "common" : share >= 0.2 ? "regular" : share >= 0.05 ? "occasional" : "rare";
  const toIso = (stamp: string) => {
    const [d, t] = stamp.split(" ");
    return new Date(localToMs(d, t)).toISOString();
  };
  return {
    ...traitsOf(info as Traits),
    sci,
    com: info.com,
    slug: info.slug,
    rank: info.rank,
    art: info.art,
    today: index.daily[today]?.[sci] ?? 0,
    week: weekN,
    total: s?.total ?? 0,
    first: s ? toIso(s.first) : null,
    last: s ? toIso(s.last) : null,
    hours,
    days: lastDays(30, today).map((date) => ({ date, n: index.daily[date]?.[sci] ?? 0 })),
    bestClip: plain(clips[0]),
    todayClip: plain(clips.find((c) => c.date === today)),
    clipCount: clips.length,
    daysHeard,
    heardOn,
    notHeardOn,
    blocked: !!marks?.always,
    corrections: listCorrections(await loadCorrections()).filter((c) => c.from.sci === sci || c.to.sci === sci),
    daysTotal,
    rarity,
    ...(index.station ? { station: publicStation(index.station) } : {}),
  };
}

/**
 * The frame's place for the public site: one decimal (about 11 km), enough to
 * pin it on a map of Africa without giving away the house.
 */
function publicStation(s: NonNullable<IndexFile["station"]>): NonNullable<IndexFile["station"]> {
  const round = (v?: number) => (v === undefined ? undefined : Math.round(v * 10) / 10);
  return { ...(s.name ? { name: s.name } : {}), ...(s.lat !== undefined ? { lat: round(s.lat) } : {}), ...(s.lon !== undefined ? { lon: round(s.lon) } : {}) };
}

/** Shapes shared by the station forwarder, the API and the UI. */
import type { Rules } from "./rules";

export type Detection = {
  t: string; // "HH:MM:SS" station-local
  sci: string;
  com: string;
  conf: number; // 0..1
  file?: string; // BirdNET-Pi clip file name, if one was extracted
  clip?: string; // URL of an uploaded clip
  was?: string; // BirdNET's own name for it (sci), where someone corrected it; never stored
};

/** `all`: the station sent every match, not only the birds that passed its rule (Bird Frame since 23 Dec 2026). */
export type DayFile = { date: string; detections: Detection[]; updated: string; all?: boolean };

/**
 * Birds someone marked "not heard": sci -> day -> when it was marked (ISO). Day files
 * keep every call the station sent; these are left out whenever a day is read, so the
 * mark survives the station re-sending the day and can be undone. `always` (when it was
 * set, ISO) blocks the bird: not heard on any day, past or to come, nor on the frame.
 */
export type NotHeardFile = Record<string, { com: string; days: Record<string, string>; always?: string }>;

/**
 * Birds BirdNET names wrongly here: its name (sci) -> the real bird (sci), on single days or
 * `always`. Day files keep BirdNET's names; corrections are applied whenever a day is read,
 * so they cover past days, survive the station re-sending a day, and can be undone.
 */
export type CorrectionsFile = Record<string, { days: Record<string, string>; always?: string }>;

type Named = { sci: string; com: string; slug: string; art: { perched?: ArtDims; flight?: ArtDims } };
/** What BirdNET called `from` is counted as `to`, always or on these days. */
export type Correction = { from: Named; to: Named; always: boolean; dates: string[] };

/** first/last are "YYYY-MM-DD HH:MM:SS" station-local. */
export type SpeciesIndex = { com: string; first: string; last: string; total: number };

export type IndexFile = {
  updated: string;
  demo?: boolean;
  station?: { name?: string; lat?: number; lon?: number };
  days: Record<string, { n: number; species: number }>;
  daily: Record<string, Record<string, number>>; // date -> sci -> count
  species: Record<string, SpeciesIndex>; // sci -> summary
  rules?: Rules; // the rules these counts were made with
};

export type BirdEvent = {
  type: "new_species" | "first_today";
  sci: string;
  com: string;
  time: string; // "YYYY-MM-DD HH:MM:SS"
  conf?: number;
};

/** `maybe`: matches the station thinks too unsure to show. Kept apart, so an older site just ignores them. */
export type StationDay = { date: string; detections: Detection[]; maybe?: Detection[] };

/**
 * What the station posts. Each day is sent whole (the station's database is
 * the truth); the server derives the index from the days it has.
 */
export type IngestPayload = {
  station?: { name?: string; lat?: number; lon?: number };
  demo?: boolean;
  day?: StationDay;
  days?: StationDay[];
  events?: BirdEvent[];
};

export type Range = "today" | "24h" | "week" | "month" | "all";
export const RANGES: Range[] = ["today", "24h", "week", "month", "all"];
export const RANGE_LABEL: Record<Range, string> = {
  today: "Today",
  "24h": "24 hours",
  week: "This week",
  month: "This month",
  all: "All time",
};

export type ArtDims = { w: number; h: number; v?: string }; // v: content hash, busts caches

/** Field-guide facts from the sticker dataset (AviList 2026, AVONET mass, BirdLife status). */
export type Traits = {
  order?: string; // "Passeriformes"
  orderEn?: string; // "Perching birds"
  family?: string; // "Pycnonotidae"
  familyEn?: string; // "Bulbuls"
  seq?: number; // AviList sequence, for taxonomic order
  mass?: number; // grams
  iucn?: string; // "LC", "NT", "VU", "EN", "CR", "DD"…
  ebird?: string;
};

export type SpeciesSummary = Traits & {
  sci: string;
  com: string;
  slug: string;
  rank: number;
  art: { perched?: ArtDims; flight?: ArtDims; best?: "perched" | "flight" };
  n: number;
  first: string | null; // ISO instant, first call within the range
  last: string | null; // ISO instant
  since?: string; // ISO instant: the first time this bird was ever heard
  hours: number[]; // 24 buckets within the range (from day files only)
  best: number; // best confidence in range
  clip?: string; // most recent uploaded clip in range
};

/** Half-hour buckets through the station day: today so far, and the mean of the previous 7 days. */
export type Rhythm = { today: number[]; week: number[]; nowMinute: number; buckets: number };

export type DetectionsResponse = {
  range: Range;
  rhythm: Rhythm;
  now: string;
  tz: string;
  demo: boolean;
  lastHeard: string | null;
  totals: { detections: number; species: number };
  species: SpeciesSummary[];
  days: { date: string; n: number }[]; // every day the station has sent, oldest first
};

export type DaySeries = { date: string; detections: number; species: number };

export type StatsResponse = {
  now: string;
  tz: string;
  demo: boolean;
  firstDay: string | null;
  today: { detections: number; species: number };
  week: { detections: number; species: number; newSpecies: number };
  allTime: { detections: number; species: number };
  busiestHour: number | null;
  hours: number[]; // last 7 days, 24 buckets
  rhythm: Rhythm;
  days: DaySeries[]; // last 30 days
  topWeek: { sci: string; com: string; slug: string; n: number; art: SpeciesSummary["art"] }[];
  newThisWeek: { sci: string; com: string; slug: string; first: string; art: SpeciesSummary["art"] }[];
  /** Birds marked as false matches, latest mark first. */
  notHeard: { sci: string; com: string; slug: string; dates: string[]; art: SpeciesSummary["art"] }[];
  lifeList: { sci: string; com: string; slug: string; first: string; total: number; art: SpeciesSummary["art"] }[];
};

/** Every match on one day, for the Settings page. */
export type MatchesResponse = {
  date: string;
  today: string;
  dates: string[]; // days the station has sent, newest first
  all: boolean; // false: only birds that passed the rule at the time were sent
  rules: Rules;
  blocked: { sci: string; com: string; slug: string; art: SpeciesSummary["art"] }[]; // never shown, whatever the day
  corrections: Correction[];
  birds: {
    sci: string;
    com: string;
    slug: string;
    art: SpeciesSummary["art"];
    rare: boolean; // hardly ever recorded near Kampala
    notHeard: boolean; // marked as a false match that day
    really?: { com: string; slug: string }; // the bird it is counted as that day, if someone corrected it
    blocked: boolean;
    calls: { t: string; conf: number }[]; // newest first
  }[];
};

export type SpeciesDetail = Traits & {
  sci: string;
  com: string;
  slug: string;
  rank: number;
  art: SpeciesSummary["art"];
  today: number;
  week: number;
  total: number;
  first: string | null;
  last: string | null;
  hours: number[]; // last 7 days
  days: { date: string; n: number }[]; // last 30 days
  bestClip: Clip | null; // the most confident window recording ever
  todayClip: Clip | null; // the most confident one today (may be the same as bestClip)
  clipCount: number; // window recordings kept for this bird
  daysHeard: number;
  heardOn: string[]; // every day it was heard, oldest first
  notHeardOn: string[]; // days marked as a false match, oldest first
  blocked: boolean; // never shown, on the site or the frame
  corrections: Correction[]; // those from or to this bird
  daysTotal: number;
  rarity: "common" | "regular" | "occasional" | "rare";
  station?: { name?: string; lat?: number; lon?: number };
};

export type SpeciesMedia = {
  fetched: string;
  xc?: boolean; // xeno-canto answered when this was fetched (so a new XC_API_KEY refreshes older entries)
  v?: number; // MEDIA_VERSION when fetched
  wikipedia?: { title: string; url: string; extract: string; thumb?: string };
  more?: { title: string; text: string }[]; // looks, food, nesting…, where the article's opening is short
  facts?: { found?: string; habitat?: string; eats?: string };
  rangeMap?: { url: string; page: string; credit?: string };
  gbif?: { key: number; family?: string; order?: string; genus?: string };
  call?: { url: string; credit: string; source: "xeno-canto" | "wikimedia" | "inaturalist"; page?: string };
  links: { label: string; url: string }[];
};

/** `was`: what BirdNET called it, if someone corrected it. */
export type Clip = { url: string; at: string; conf: number; was?: string };

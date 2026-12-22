/**
 * Reference material for a species. What is written about it ships with the site
 * (src/data/about.json, scripts/build_about.mjs), so a page never depends on
 * Wikipedia answering; only a bird outside the list is looked up there. The
 * range key, a reference recording (xeno-canto if a key is set, otherwise
 * Wikimedia Commons) and the links are fetched and cached for 30 days.
 */
import aboutData from "@/data/about.json";
import { getJSON, putJSON } from "./store";
import type { SpeciesMedia } from "./model";
import { speciesBySlug } from "./species";

type About = { title?: string; text?: string[]; more?: { title: string; text: string }[]; found?: string; habitat?: string; eats?: string; alt?: string; xc?: string[]; call?: SpeciesMedia["call"] };
const ABOUT = aboutData as Record<string, About>;

const UA = "betts-birds/1.0 (bird frame website)";
const TTL_MS = 30 * 24 * 3600 * 1000;
const MEDIA_VERSION = 3; // bump to refetch every cached entry

async function json<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: ctrl.signal, cache: "no-store" });
    clearTimeout(t);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

type WikiSummary = {
  title: string;
  extract: string;
  thumbnail?: { source: string };
  content_urls?: { desktop?: { page: string } };
  type?: string;
};

/** The whole lead section as plain text (the summary endpoint only gives the first paragraph). */
async function wikipediaIntro(title: string): Promise<string | undefined> {
  const r = await json<{ query?: { pages?: Record<string, { extract?: string }> } }>(
    `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`,
  );
  const page = Object.values(r?.query?.pages ?? {})[0];
  const text = page?.extract?.trim();
  return text && text.length > 40 ? text : undefined;
}

async function wikipedia(sci: string, com: string) {
  for (const q of [sci, com]) {
    const s = await json<WikiSummary>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q.replace(/ /g, "_"))}`);
    if (s && s.type !== "disambiguation" && s.extract) {
      const intro = await wikipediaIntro(s.title);
      return {
        title: s.title,
        url: s.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(q.replace(/ /g, "_"))}`,
        extract: intro && intro.length > s.extract.length ? intro : s.extract,
        ...(s.thumbnail?.source ? { thumb: s.thumbnail.source } : {}),
      };
    }
  }
  return undefined;
}

type Claims = Record<string, { mainsnak?: { datavalue?: { value: unknown } } }[]>;

async function wikidata(sci: string): Promise<Claims | null> {
  const search = await json<{ search?: { id: string }[] }>(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=1&search=${encodeURIComponent(sci)}`,
  );
  const id = search?.search?.[0]?.id;
  if (!id) return null;
  const ent = await json<{ entities?: Record<string, { claims?: Claims }> }>(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=${id}`,
  );
  return ent?.entities?.[id]?.claims ?? null;
}

const claimStr = (c: Claims | null, p: string): string | undefined => {
  const v = c?.[p]?.[0]?.mainsnak?.datavalue?.value;
  return typeof v === "string" ? v : undefined;
};
const commonsFile = (name: string, width?: number) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(name.replace(/ /g, "_"))}${width ? `?width=${width}` : ""}`;
const commonsPage = (name: string) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name.replace(/ /g, "_"))}`;

type XCRec = { file: string; rec: string; cnt: string; url: string; lic: string; q: string; type: string; length?: string };
type XC = { recordings?: XCRec[] };

/** "1:23" -> 83 seconds */
const seconds = (len?: string) => (len ?? "").split(":").reduce((t, p) => t * 60 + (Number(p) || 0), 0);

/** A reference recording from xeno-canto; `answered` is false when xeno-canto couldn't be asked. */
async function xenoCanto(sci: string): Promise<{ answered: boolean; call?: NonNullable<SpeciesMedia["call"]> }> {
  const key = process.env.XC_API_KEY;
  if (!key) return { answered: false };
  const search = async (quality: string) => {
    const q = `sp:"${sci}" q:${quality}`;
    const data = await json<XC>(`https://xeno-canto.org/api/3/recordings?query=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}`);
    return data && Array.isArray(data.recordings) ? data.recordings : null;
  };
  // the best-rated recordings first, then good ones for birds with none rated A
  let recs = await search("A");
  if (recs === null) return { answered: false };
  if (!recs.length) recs = (await search("B")) ?? [];
  // a song or call of 5 to 90 seconds plays well here; anything else only if that's all there is
  const fits = (r: XCRec) => seconds(r.length) >= 5 && seconds(r.length) <= 90;
  const pick = recs.find((r) => /song|call/i.test(r.type) && fits(r)) ?? recs.find(fits) ?? recs[0];
  if (!pick?.file) return { answered: true };
  const page = pick.url.startsWith("//") ? `https:${pick.url}` : pick.url;
  return { answered: true, call: { url: pick.file.startsWith("//") ? `https:${pick.file}` : pick.file, credit: `${pick.rec} · xeno-canto (${pick.cnt})`, source: "xeno-canto", page } };
}

type GbifMatch = { usageKey?: number; matchType?: string; family?: string; order?: string; genus?: string };

/** GBIF taxon key, used for the uniform occurrence map, plus family and order. */
async function gbif(sci: string): Promise<SpeciesMedia["gbif"] | undefined> {
  const m = await json<GbifMatch>(`https://api.gbif.org/v1/species/match?rank=SPECIES&name=${encodeURIComponent(sci)}`);
  if (!m?.usageKey || m.matchType === "NONE" || m.matchType === "HIGHERRANK") return undefined;
  return {
    key: m.usageKey,
    ...(m.family ? { family: m.family } : {}),
    ...(m.order ? { order: m.order } : {}),
    ...(m.genus ? { genus: m.genus } : {}),
  };
}

/** The text that ships with the site, laid over whatever was fetched. */
function withAbout(slug: string, media: SpeciesMedia): SpeciesMedia {
  const a = ABOUT[slug];
  if (!a) return media;
  const { found, habitat, eats } = a;
  return {
    ...media,
    ...(a.title && a.text
      ? { wikipedia: { title: a.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(a.title.replace(/ /g, "_"))}`, extract: a.text.join("\n\n") } }
      : {}),
    ...(a.more ? { more: a.more } : {}),
    ...(a.call && !media.call ? { call: a.call } : {}),
    facts: { found, habitat, eats },
  };
}

/** xeno-canto under each name in turn, until one has a recording. */
async function xenoCantoAny(names: string[]) {
  let r = await xenoCanto(names[0]);
  for (const name of names.slice(1)) {
    if (!r.answered || r.call) break;
    r = await xenoCanto(name);
  }
  return r;
}

export async function speciesMedia(slug: string, sci: string, com: string): Promise<SpeciesMedia> {
  return withAbout(slug, await fetchedMedia(slug, sci, com));
}

async function fetchedMedia(slug: string, sci: string, com: string): Promise<SpeciesMedia> {
  const key = `meta/${slug}.json`;
  const cached = await getJSON<SpeciesMedia>(key);
  // entries cached before the GBIF map existed are refreshed, and so are ones
  // fetched before there was a xeno-canto key, so a new key works at once
  const stale = cached?.v !== MEDIA_VERSION || cached?.gbif === undefined || (!!process.env.XC_API_KEY && !cached?.xc);
  if (cached && !stale && Date.now() - new Date(cached.fetched).getTime() < TTL_MS) return cached;

  const about = ABOUT[slug];
  const alt = about?.alt; // the same bird under its other scientific name
  const [wiki, claims, xc, gb] = await Promise.all([
    about?.title ? { title: about.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(about.title.replace(/ /g, "_"))}`, extract: "" } : wikipedia(sci, com),
    wikidata(sci),
    xenoCantoAny([sci, ...(alt ? [alt] : []), ...(about?.xc ?? [])]),
    gbif(sci).then((r) => r ?? (alt ? gbif(alt) : undefined)),
  ]);
  const rangeFile = claimStr(claims, "P181");
  const audioFile = claimStr(claims, "P51");
  const ebird = speciesBySlug(slug)?.ebird ?? claimStr(claims, "P3444");
  const inat = claimStr(claims, "P3151");
  const xcSlug = sci.trim().replace(/\s+/g, "-");

  const links: SpeciesMedia["links"] = [];
  if (wiki) links.push({ label: "Wikipedia", url: wiki.url });
  if (ebird) {
    links.push({ label: "eBird", url: `https://ebird.org/species/${ebird}` });
    links.push({ label: "Birds of the World (Cornell Lab)", url: `https://birdsoftheworld.org/bow/species/${ebird}/cur/introduction` });
    links.push({ label: "Macaulay Library recordings", url: `https://search.macaulaylibrary.org/catalog?taxonCode=${ebird}&mediaType=audio` });
  } else {
    links.push({ label: "eBird", url: `https://ebird.org/explore?q=${encodeURIComponent(com)}` });
  }
  links.push({ label: "xeno-canto recordings", url: `https://xeno-canto.org/species/${xcSlug}` });
  if (inat) links.push({ label: "iNaturalist", url: `https://www.inaturalist.org/taxa/${inat}` });

  const media: SpeciesMedia = {
    fetched: new Date().toISOString(),
    v: MEDIA_VERSION,
    ...(xc.answered ? { xc: true } : {}),
    ...(wiki && !about?.title ? { wikipedia: wiki } : {}), // the site's own text is added by withAbout
    ...(gb ? { gbif: gb } : {}),
    ...(rangeFile ? { rangeMap: { url: commonsFile(rangeFile, 1000), page: commonsPage(rangeFile), credit: "Wikimedia Commons" } } : {}),
    ...(xc.call
      ? { call: xc.call }
      : audioFile
        ? { call: { url: commonsFile(audioFile), credit: "Wikimedia Commons", source: "wikimedia" as const, page: commonsPage(audioFile) } }
        : {}),
    links,
  };
  // only cache a full answer for the full period: a lookup that came back empty may
  // just have been refused (Wikipedia and Wikidata limit bursts), so it retries in 6 hours
  if (wiki && media.call && gb) await putJSON(key, media);
  else await putJSON(key, { ...media, fetched: new Date(Date.now() - TTL_MS + 6 * 3600 * 1000).toISOString() });
  return media;
}

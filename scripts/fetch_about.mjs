/**
 * Downloads the opening of every bird's English Wikipedia article, and the
 * whole article where that opening is short, as plain text into
 * .data/wikipedia.json (not committed), for scripts/build_about.mjs.
 *
 *   node scripts/fetch_about.mjs        (safe to stop and re-run)
 *
 * One request at a time, waiting whenever Wikipedia asks: it refuses bursts.
 */
import fs from "node:fs";

const OUT = new URL("../.data/wikipedia.json", import.meta.url);
const { species } = JSON.parse(fs.readFileSync(new URL("../src/data/species.json", import.meta.url), "utf8"));
const got = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(params) {
  const url = "https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", formatversion: "2", redirects: "1", ...params });
  for (let tries = 0; tries < 12; tries++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "betts-birds/1.0 (bird frame website)" }, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      await sleep((Number(r.headers.get("retry-after")) || 15) * 1000 + 1000);
    } catch {
      await sleep(5000);
    }
  }
  throw new Error("Wikipedia keeps refusing; run this again later");
}

/** A title as given -> the page it leads to, after Wikipedia's normalising and redirects. */
function resolve(q, title) {
  for (const step of [...(q.normalized ?? []), ...(q.redirects ?? [])]) if (step.from === title) title = step.to;
  return q.pages.find((p) => p.title === title);
}

const HOLE = "\u0000"; // stands for something plain text can't show; its sentence is left out

/** {{cvt|18|-|20|cm}} -> "18–20 cm" */
function convert(args) {
  const a = args.filter((x) => !x.includes("="));
  const range = /^(-|–|to|and|x|by|or)$/;
  const isRange = range.test(a[1] ?? "");
  const unit = { g: "g", kg: "kg", cm: "cm", mm: "mm", m: "m", km: "km", in: "in", ft: "ft", oz: "oz", lb: "lb", "km/h": "km/h", km2: "km²", sqkm: "km²", "°C": "°C", C: "°C", ha: "ha" }[a[isRange ? 3 : 1]];
  if (!unit || !/^[\d.,]+$/.test(a[0]) || (isRange && !/^[\d.,]+$/.test(a[2] ?? ""))) return HOLE;
  return isRange ? `${a[0]}${a[1].length > 1 && a[1] !== "to" ? ` ${a[1]} ` : "–"}${a[2]} ${unit}` : `${a[0]} ${unit}`;
}
function template(inner) {
  const [name, ...args] = inner.split("|").map((x) => x.trim());
  const n = name.toLowerCase();
  if (/^(convert|cvt)$/.test(n)) return convert(args);
  if (/^(nbsp|spaces?|snd|spnd|spaced ndash)$/.test(n)) return n.startsWith("s") && n !== "space" && n !== "spaces" ? " – " : " ";
  if (/^(lang|transl|transliteration)$/.test(n)) return args[1] ?? "";
  if (/^(nowrap|em|small|birdsong|not a typo|sic)$/.test(n)) return args[0] ?? "";
  if (/^(cite|citation|sfn|r$|rp$|refn|efn|cn$|clarify|when|who|which|dubious|better source|main|see also|further|multiple image|gallery|clear|-$|unreferenced|more citations|expand|stub|short description|use |listen|quote box|page needed|by whom|update|vague|primary source|clade|portal|anchor|failed ver|harv|as of$)/.test(n)) return "";
  return HOLE;
}
/** Page source -> plain text with its == headings ==; sentences that held something unreadable are dropped. */
function plain(src) {
  let t = src.replace(/<!--[\s\S]*?-->/g, "").replace(/<ref[^>]*\/>/gi, "").replace(/<ref[\s\S]*?<\/ref>/gi, "").replace(/<gallery[\s\S]*?<\/gallery>/gi, "").replace(/\{\|[\s\S]*?\n\|\}/g, "");
  for (let was = ""; was !== t; ) t = (was = t).replace(/\{\{([^{}]*)\}\}/g, (_, x) => template(x));
  for (let was = ""; was !== t; ) {
    was = t;
    t = t.replace(/\[\[([^[\]]*)\]\]/g, (_, x) => (/^\s*(file|image|category):/i.test(x) ? "" : x.split("|").pop()));
  }
  t = t.replace(/\[https?:\S+ ?([^\]]*)\]/g, "$1").replace(/'{2,}/g, "").replace(/<br ?\/?>/gi, " ").replace(/<\/?[a-z][^>]*>/gi, "").replace(/&nbsp;/g, " ").replace(/&ndash;/g, "–").replace(/&mdash;/g, "—").replace(/&amp;/g, "&").replace(/&thinsp;/g, "");
  return t
    .split("\n")
    .filter((l) => !/^[*#:;|!]/.test(l))
    .map((l) => (l.startsWith("=") ? l : l.split(/(?<=[a-z0-9)"”\u0000][.!?]) +(?=[A-Z])/).filter((x) => !/[\u0000{}[\]|]/.test(x)).join(" ")))
    .join("\n");
}

const THIN = 600; // an opening shorter than this (characters) needs the rest of the article
const save = () => fs.writeFileSync(OUT, JSON.stringify(got));

// 1. the openings, 20 birds at a time: by scientific name, then by English name for any not found
for (const name of ["sci", "com"]) {
  const todo = species.filter((s) => !got[s.slug]);
  for (let i = 0; i < todo.length; i += 20) {
    const batch = todo.slice(i, i + 20);
    const q = (await ask({ prop: "extracts|pageprops", exintro: "1", explaintext: "1", exlimit: "20", ppprop: "disambiguation", titles: batch.map((s) => s[name]).join("|") })).query;
    for (const s of batch) {
      const page = resolve(q, s[name]);
      if (page?.extract && page.pageprops?.disambiguation === undefined) got[s.slug] = { title: page.title, lead: page.extract.trim() };
    }
    save();
    await sleep(1500);
  }
}
// 2. the whole article where the opening says little, 50 at a time. Plain text comes one
//    article per request, which Wikipedia limits to a few a minute, so this takes the page source.
const todo = species.filter((s) => got[s.slug] && got[s.slug].full === undefined && got[s.slug].lead.length < THIN);
for (let i = 0; i < todo.length; i += 50) {
  const batch = todo.slice(i, i + 50);
  const q = (await ask({ prop: "revisions", rvprop: "content", rvslots: "main", titles: [...new Set(batch.map((s) => got[s.slug].title))].join("|") })).query;
  for (const s of batch) got[s.slug].full = plain(resolve(q, got[s.slug].title)?.revisions?.[0]?.slots?.main?.content ?? "");
  save();
  await sleep(3000);
}
const none = species.filter((s) => !got[s.slug]);
const thin = species.filter((s) => got[s.slug]?.full !== undefined);
console.log(`${species.length - none.length} articles (${thin.length} with a short opening); none for ${none.length}: ${none.map((s) => s.sci).join(", ")}`);

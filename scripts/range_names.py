"""Write src/data/range-names.json: what /api/range needs to draw renamed birds.

  python scripts/range_names.py cache.json        (about 30 minutes: GBIF limits how fast it answers)

The range maps come from GBIF's records, asked for by species key. For some birds
that misses most records, so this lists those birds by the key the site asks with:
  keys     the GBIF keys to draw instead (ours belongs to a retired name, or the
           bird's records sit under another name with its own key)
  dots     map pixels with records under names GBIF doesn't know yet: it files
           those by genus only, so no key finds them. Dot n is column n % 1024,
           row n // 1024 over tiles x 18..19, y 7..9.

GBIF's "adhoc" tiles can search by name, but they merge nearby records into a few
dots, so these are worked out here from the records themselves. Drawn 3 x 3 pixels
they match GBIF's own tiles (checked on three birds it does know: 93-100% overlap).

The names below were found on 15 Dec 2026 by listing the names used for East
African records (facet=verbatimScientificName) that GBIF matches to no species or
to a different one. cache.json keeps GBIF's answers, so a stopped run carries on.
"""
from __future__ import annotations
import json, sys, time, urllib.parse, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent          # betts-birds-website
ROOT = HERE.parent
LISTS = [ROOT / "uganda_species.txt", ROOT / "extra_species.txt"]
OUT = HERE / "src" / "data" / "range-names.json"

# BirdNET's name -> other names for the same bird (or for the part of it found in East Africa)
NEWER = {
    "Accipiter badius": ["Tachyspiza badia"],
    "Accipiter melanoleucus": ["Astur melanoleucus"],
    "Accipiter minullus": ["Tachyspiza minulla"],
    "Accipiter tachiro": ["Aerospiza tachiro"],
    "Butorides striata": ["Butorides atricapilla"],
    "Cecropis daurica": ["Cecropis melanocrissus"],
    "Charadrius dubius": ["Thinornis dubius"],
    "Charadrius tricollaris": ["Thinornis tricollaris"],
    "Chloropicus fuscescens": ["Dendropicos fuscescens"],
    "Chloropicus goertae": ["Dendropicos goertae"],
    "Chloropicus griseocephalus": ["Dendropicos griseocephalus"],
    "Chloropicus namaquus": ["Dendropicos namaquus"],
    "Chloropicus spodocephalus": ["Dendropicos spodocephalus"],
    "Emberiza flaviventris": ["Fringillaria flaviventris"],
    "Emberiza tahapisi": ["Fringillaria tahapisi"],
    "Guttera pucherani": ["Guttera verreauxi"],
    "Hedydipna collaris": ["Anthodiaeta collaris"],
    "Ixobrychus minutus": ["Botaurus minutus"],
    "Ixobrychus sturmii": ["Botaurus sturmii"],
    "Mirafra africana": ["Corypha africana", "Corypha athi", "Corypha kidepoensis", "Corypha nigrescens"],
    "Mirafra rufocinnamomea": ["Amirafra rufocinnamomea"],
    "Platysteira castanea": ["Dyaphorophyia castanea"],
    "Platysteira concreta": ["Dyaphorophyia concreta"],
    "Ptyonoprogne fuligula": ["Ptyonoprogne rufigula"],
    "Stiphrornis erythrothorax": ["Stiphrornis mabirae", "Stiphrornis xanthogaster"],
}


# The map's tiles (src/app/api/range): zoom 4, 512 px per 11.25 degrees, from 22.5 E, 11.25 N
WEST, NORTH = 22.5, 11.25
SHOWN = {"decimalLongitude": "28,43", "decimalLatitude": "-13,6"}  # the part the map shows (CROP), with a margin
PER_DEGREE, COLUMNS, ROWS = 512 / 11.25, 1024, 1536
PAGE = 300  # the most records GBIF gives at once


def get(path: str, **query) -> dict:
    url = f"https://api.gbif.org/v1/{path}?{urllib.parse.urlencode(query)}"
    for i in range(12):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "range-check/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                answer = json.load(r)
            time.sleep(0.2)
            return answer
        except OSError:  # 429: asked too fast
            time.sleep(4 * (i + 1))
    raise SystemExit("GBIF isn't answering; run again later to carry on")


def match(name: str) -> dict:
    m = get("species/match", rank="SPECIES", name=name)  # as src/lib/external.ts asks
    return {k: m.get(k) for k in ("usageKey", "speciesKey", "matchType")}


def dots(**query) -> list[int]:
    """The map pixels with records, read record by record."""
    found, offset = set(), 0
    while True:
        page = get("occurrence/search", limit=PAGE, offset=offset, hasGeospatialIssue="false", **SHOWN, **query)
        for r in page["results"]:
            col = int((r["decimalLongitude"] - WEST) * PER_DEGREE)
            row = int((NORTH - r["decimalLatitude"]) * PER_DEGREE)
            if 0 <= col < COLUMNS and 0 <= row < ROWS:
                found.add(row * COLUMNS + col)
        offset += PAGE
        if page["endOfRecords"] or offset >= 99_900:  # GBIF pages no further than 100,000
            return sorted(found)


def main():
    cache_path = Path(sys.argv[1])
    cache = json.loads(cache_path.read_text("utf-8")) if cache_path.exists() else {}

    def ask(key, fetch):
        if key not in cache:
            cache[key] = fetch()
            cache_path.write_text(json.dumps(cache), "utf-8")
        return cache[key]

    birds = sorted({l.split("|", 1)[0].strip() for f in LISTS for l in f.read_text("utf-8").splitlines() if "|" in l})
    out = {}
    for sci in birds:
        m = ask(sci, lambda: match(sci))
        if not m["usageKey"] or m["matchType"] in ("NONE", "HIGHERRANK"):
            continue  # the site shows no GBIF map for it
        keys, extra = [m["speciesKey"] or m["usageKey"]], set()
        for name in NEWER.get(sci, []):
            known = ask(name, lambda: match(name))["speciesKey"]
            if not known:
                extra |= set(ask(f"dots of {name}", lambda: dots(verbatimScientificName=name)))
                print(name, len(extra), "dots", flush=True)
            elif known not in keys:
                keys.append(known)
        if keys != [m["usageKey"]] or extra:
            out[str(m["usageKey"])] = {"sci": sci, "keys": keys, **({"dots": sorted(extra)} if extra else {})}
    OUT.write_text("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in out.items()) + "\n}\n", "utf-8")
    print(f"{len(out)} of {len(birds)} birds need it -> {OUT}")


if __name__ == "__main__":
    main()

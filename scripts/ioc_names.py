"""British (IOC) English names for every bird the site can show.

BirdNET reports birds with eBird/Clements names ("Gray Crowned-Crane"). The site
uses the IOC World Bird List instead, the standard British English names
("Grey Crowned Crane"), and IOC family names. This reads the IOC master list and
the IOC cross-reference to other lists and writes scripts/ioc_names.json, which
import_art.py applies when it builds src/data/species.json.

Get the two spreadsheets from https://www.worldbirdnames.org/new/ioc-lists/master-list-2/
("Master list" and "Comparison of IOC x.y with other world lists"), then:

  python scripts/ioc_names.py master_ioc_list_v15.2.xlsx IOC_15.2_vs_other_lists.xlsx
"""
from __future__ import annotations
import json, re, sys
from pathlib import Path
import openpyxl

HERE = Path(__file__).resolve().parent.parent          # betts-birds-website
ROOT = HERE.parent
LISTS = [ROOT / "uganda_species.txt", ROOT / "extra_species.txt"]
OUT = HERE / "scripts" / "ioc_names.json"
# Names the family prefers to IOC's. Uganda's barn owls are the African race of Tyto alba,
# so IOC's "Western Barn Owl" read like a European bird.
LOCAL_NAMES = {"Tyto alba": "African Barn Owl"}


def uk_spelling(name: str) -> str:
    """The fallback for a bird IOC can't match: British spelling of an eBird name."""
    name = re.sub(r"\bGray", "Grey", name)
    name = re.sub(r"\bgray", "grey", name)
    name = re.sub(r"olor(ed)?\b", lambda m: "olour" + (m.group(1) or ""), name)
    return name


def read_master(path: str):
    """IOC species (scientific -> English) and families (scientific -> English)."""
    ws = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    species, families = {}, {}
    genus = None
    for row in ws.iter_rows(min_row=5, values_only=True):
        fam_sci, fam_en, gen, epithet, english = row[3], row[4], row[5], row[6], row[10]
        if fam_sci and fam_en:
            # "Cisticolas & Allies" reads as "Cisticolas and allies" in a sentence
            families[str(fam_sci).strip()] = uk_spelling(str(fam_en).strip().replace(" & ", " and ").replace(" Allies", " allies"))
        if gen:
            genus = str(gen).strip()
        if epithet and english and genus:
            species[f"{genus} {str(epithet).strip()}".lower()] = str(english).strip()
    return species, families


# Clements v2025, AviList v2025, IOC 15.1, then older lists for names BirdNET still uses
# (HBW/BirdLife, Howard & Moore, HBW, TiF, Gaudin, Peters, Sibley & Monroe)
XREF_COLUMNS = (6, 4, 15, 7, 9, 10, 12, 13, 11, 14)


def read_crossref(path: str):
    """Other lists' scientific names -> IOC scientific name, species only.

    An old name split into several IOC species goes to the one that kept its
    species name (Bubulcus ibis -> Ardea ibis, not Ardea coromanda); the newer
    lists are trusted before the older ones."""
    ws = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    cands: dict[str, list[tuple[int, str]]] = {}
    for row in ws.iter_rows(min_row=2, values_only=True):
        ioc, rank = row[1], row[2]
        if not ioc or rank != "species":
            continue
        ioc = str(ioc).strip().lower()
        for prio, col in enumerate(XREF_COLUMNS):
            other = row[col] if col < len(row) else None
            if other:
                cands.setdefault(str(other).strip().lower(), []).append((prio, ioc))
    xref: dict[str, str] = {}
    for old, found in cands.items():
        stem = old.split()[-1][:4]
        found.sort(key=lambda c: (c[1].split()[-1][:4] != stem, c[0]))
        xref[old] = found[0][1]
    return xref


def main(master: str, crossref: str) -> int:
    species, families = read_master(master)
    xref = read_crossref(crossref)
    names, matched, fallback, changed = {}, 0, [], []
    for f in LISTS:
        if not f.exists():
            continue
        for line in f.read_text(encoding="utf-8").splitlines():
            if "|" not in line:
                continue
            sci, com = (x.strip() for x in line.split("|", 1))
            key = sci.lower()
            ioc = species.get(key) or species.get(xref.get(key, ""))
            if ioc:
                matched += 1
                ioc = uk_spelling(ioc)  # IOC keeps a few American spellings ("Slate-colored Boubou")
            else:
                ioc = uk_spelling(com)
                fallback.append(f"{sci} | {com} -> {ioc}")
            ioc = LOCAL_NAMES.get(sci, ioc)
            names[sci] = ioc
            if ioc != com:
                changed.append(f"{com} -> {ioc}")
    OUT.write_text(json.dumps({"source": Path(master).name, "species": names, "families": families}, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"{len(names)} birds: {matched} matched to IOC, {len(fallback)} by spelling only; {len(changed)} names differ from eBird")
    for line in fallback:
        print("  no IOC match:", line)
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    sys.exit(main(sys.argv[1], sys.argv[2]))

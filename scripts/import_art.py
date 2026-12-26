"""Build the web-sized bird artwork and species table for the companion app.

Reads the Uganda species list plus extra_species.txt and, for each bird, its
huashu sticker, trims it to its outline, shrinks it to web size and writes:
  public/birds/<slug>.webp      perched pose
  public/birds/<slug>-2.webp    flight pose
  src/data/species.json         every species, its rank, which art exists,
                                and its order, family, body mass and IUCN status
                                (from the huashu sticker dataset, AviList 2026)
  public/icons/icon-*.png       site and notification icons: the crowned crane's head
  public/icons/apple-touch-icon.png, maskable-512.png
                                home-screen icons: the scarlet-chested sunbird's head on soft navy
  src/app/favicon.ico           tab icon: the crane again

Safe to re-run: unchanged sources are skipped. Run it again whenever more
stickers arrive (flying versions appear as Stickers/<slug>-2.png over time).
Stickers only: a bird with no sticker gets no picture, never a painting (the
user's choice, 10 Dec 2026).

  python scripts/import_art.py            (from betts-birds-website; uses ../ paths)
"""
from __future__ import annotations
import hashlib, json, os, re, sys
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent.parent          # betts-birds-website
ROOT = HERE.parent                                     # betts-birds
ILLUS = ROOT / "avian-art" / "avian" / "assets" / "illustrations"
STICKERS = ILLUS / "Stickers"                          # huashu-bird-sticker, CC BY 4.0; the only art used
STICKER_DATA = ROOT / "stickers" / "data"              # species.json (AviList + traits), matches.json (slug -> AviList)
SPECIES = ROOT / "uganda_species.txt"
EXTRA = ROOT / "extra_species.txt"                     # other birds BirdNET may report at Kampala (stickers/kampala_list.py)
OUT = HERE / "public" / "birds"
ICONS = HERE / "public" / "icons"
DATA = HERE / "src" / "data" / "species.json"
# Weights (AVONET, eBird sheet, CC BY 4.0) and IUCN status (Wikidata, checked against GBIF) for birds the
# sticker dataset leaves blank, mostly because it files them under a newer scientific name
GAPS = HERE / "scripts" / "trait_gaps.json"
UK_NAMES = HERE / "scripts" / "ioc_names.json"         # British (IOC) names; scripts/ioc_names.py
MAX_SIDE = 640

slug = lambda s: re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def is_cut(p: Path) -> bool:
    try:
        with Image.open(p) as im:
            return im.mode == "RGBA" and im.getchannel("A").getextrema()[0] == 0
    except Exception:
        return False


def find(stem: str) -> Path | None:
    p = STICKERS / f"{stem}.png"
    return p if p.exists() and is_cut(p) else None


# Friendly names for orders, in the style of a field guide's contents page
ORDER_EN = {
    "Struthioniformes": "Ostriches", "Rheiformes": "Rheas", "Casuariiformes": "Cassowaries and emu",
    "Apterygiformes": "Kiwis", "Tinamiformes": "Tinamous", "Anseriformes": "Waterfowl", "Galliformes": "Gamebirds",
    "Columbiformes": "Pigeons and doves", "Pterocliformes": "Sandgrouse", "Mesitornithiformes": "Mesites",
    "Otidiformes": "Bustards", "Musophagiformes": "Turacos", "Cuculiformes": "Cuckoos",
    "Caprimulgiformes": "Nightjars", "Steatornithiformes": "Oilbird", "Nyctibiiformes": "Potoos",
    "Podargiformes": "Frogmouths", "Aegotheliformes": "Owlet-nightjars", "Apodiformes": "Swifts and hummingbirds",
    "Opisthocomiformes": "Hoatzin", "Gruiformes": "Cranes and rails", "Charadriiformes": "Shorebirds and gulls",
    "Eurypygiformes": "Sunbittern and kagu", "Phaethontiformes": "Tropicbirds", "Gaviiformes": "Loons",
    "Sphenisciformes": "Penguins", "Procellariiformes": "Albatrosses and petrels", "Ciconiiformes": "Storks",
    "Suliformes": "Cormorants and darters", "Pelecaniformes": "Herons, ibises and pelicans",
    "Phoenicopteriformes": "Flamingos", "Podicipediformes": "Grebes", "Cathartiformes": "New World vultures",
    "Accipitriformes": "Hawks and eagles", "Strigiformes": "Owls", "Coliiformes": "Mousebirds",
    "Leptosomiformes": "Cuckoo-roller", "Trogoniformes": "Trogons", "Bucerotiformes": "Hornbills and hoopoes",
    "Coraciiformes": "Kingfishers and bee-eaters", "Piciformes": "Woodpeckers and barbets",
    "Cariamiformes": "Seriemas", "Falconiformes": "Falcons", "Psittaciformes": "Parrots",
    "Passeriformes": "Perching birds",
}


def load_traits() -> dict[str, dict]:
    """slug -> {order, orderEn, family, familyEn, seq, mass, iucn, ebird} from the sticker dataset."""
    try:
        recs = json.loads((STICKER_DATA / "species.json").read_text(encoding="utf-8"))["species"]
        matches = json.loads((STICKER_DATA / "matches.json").read_text(encoding="utf-8"))
    except (OSError, ValueError, KeyError):
        print("sticker dataset not found; species get no taxonomy, mass or status")
        return {}
    by_sci = {r["scientificName"].lower(): r for r in recs}
    out = {}
    for slug_, m in matches.items():
        name = (m.get("avilist") or m.get("sci") or "").lower()
        r = by_sci.get(name) or by_sci.get(" ".join(name.split()[:2]))
        if not r:
            continue
        tax = r.get("taxonomy") or {}
        mass = ((r.get("traits") or {}).get("massG"))
        iucn = ((r.get("conservation") or {}).get("iucn") or "").split(" ")[0] or None
        out[slug_] = {k: v for k, v in {
            "order": tax.get("order"),
            "orderEn": ORDER_EN.get(tax.get("order") or "", tax.get("order")),
            "family": tax.get("family"),
            "familyEn": tax.get("familyEnglish"),
            "seq": tax.get("seq"),
            "mass": round(mass, 1 if mass < 100 else 0) if isinstance(mass, (int, float)) else None,
            "iucn": iucn,
            "ebird": (r.get("ids") or {}).get("ebird"),
        }.items() if v is not None}
    return out


def convert(src: Path, dst: Path) -> tuple[int, int]:
    with Image.open(src) as im:
        im = im.convert("RGBA")
        bbox = im.getchannel("A").getbbox()
        if bbox:
            im = im.crop(bbox)
        scale = min(1.0, MAX_SIDE / max(im.size))
        if scale < 1.0:
            im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
        dst.parent.mkdir(parents=True, exist_ok=True)
        tmp = dst.with_suffix(".tmp.webp")
        im.save(tmp, "WEBP", quality=84, method=4)
        os.replace(tmp, dst)
        return im.size


CRANE = STICKERS / "balearica-regulorum.png"   # Grey Crowned Crane, Uganda's national bird
CRANE_HEAD = (0.023, 0.0225, 0.458)                 # head and crest: left, top, right as fractions of the sticker width/height


def crane_disc(size: int) -> Image.Image:
    """The crane's head on a white circle, transparent outside it."""
    with Image.open(CRANE) as im:
        im = im.convert("RGBA")
        W, H = im.size
        x0, y0, x1 = CRANE_HEAD
        side = round((x1 - x0) * W)                  # square crop
        left, top = round(x0 * W), round(y0 * H)
        head = im.crop((left, top, left + side, top + side)).resize((size, size), Image.LANCZOS)
    disc = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    disc.alpha_composite(head)
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(disc, (0, 0), mask.resize((size, size), Image.LANCZOS))
    return out


SUNBIRD = STICKERS / "chalcomitra-senegalensis.png"   # Scarlet-chested Sunbird, for the home screen
SOFT_NAVY = (70, 101, 156, 255)


def sunbird_tile(size: int, scale: float, left: float, top: float) -> Image.Image:
    """The sunbird's head and chest on a full soft-navy square (phones round the corners themselves).

    scale is the whole bird's width, left/top its corner, all as fractions of the tile."""
    with Image.open(SUNBIRD) as im:
        im = im.convert("RGBA")
        im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox())
        w = round(size * scale)
        bird = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    x, y = round(size * left), round(size * top)
    tile = Image.new("RGBA", (size, size), SOFT_NAVY)
    tile.alpha_composite(bird.crop((0, 0, min(bird.width, size - x), min(bird.height, size - y))), (x, y))
    return tile.convert("RGB")


def home_icons():
    """Home-screen icons. Android may trim the maskable one to a circle, so its bird sits further in."""
    if not SUNBIRD.exists():
        print("sunbird sticker not found; home-screen icons left as they are")
        return
    ICONS.mkdir(parents=True, exist_ok=True)
    sunbird_tile(180, 1.42, 0.09, 0.15).save(ICONS / "apple-touch-icon.png", "PNG")
    sunbird_tile(512, 1.24, 0.16, 0.20).save(ICONS / "maskable-512.png", "PNG")


def icons():
    """Tab, site and notification icons: the crowned crane's head on a white circle."""
    home_icons()
    if not CRANE.exists():
        print("crane sticker not found; icons left as they are")
        return
    ICONS.mkdir(parents=True, exist_ok=True)
    for size, name in ((512, "icon-512.png"), (192, "icon-192.png")):
        crane_disc(size).save(ICONS / name, "PNG")
    # the browser tab icon
    crane_disc(256).save(HERE / "src" / "app" / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])


def main() -> int:
    rows = []
    for line in [l for f in (SPECIES, EXTRA) if f.exists() for l in f.read_text(encoding="utf-8").splitlines()]:
        if "|" in line:
            sci, com = (x.strip() for x in line.split("|", 1))
            rows.append((sci, com))
    OUT.mkdir(parents=True, exist_ok=True)
    traits = load_traits()
    # British (IOC) bird and family names, built by scripts/ioc_names.py
    uk = json.loads(UK_NAMES.read_text(encoding="utf-8")) if UK_NAMES.exists() else {"species": {}, "families": {}}
    gaps = json.loads(GAPS.read_text(encoding="utf-8"))
    species, made, kept, missing, stickered = [], 0, 0, 0, 0
    for rank, (sci, com) in enumerate(rows, 1):
        s = slug(sci)
        art = {}
        stickered += bool(find(s))
        for pose, suffix in (("perched", ""), ("flight", "-2")):
            src = find(s + suffix)
            if not src:
                continue
            dst = OUT / f"{s}{suffix}.webp"
            if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
                with Image.open(dst) as im:
                    w, h = im.size
                kept += 1
            else:
                w, h = convert(src, dst)
                made += 1
            # v changes whenever the picture does, so browsers never keep showing a replaced one
            art[pose] = {"w": w, "h": h, "v": hashlib.md5(dst.read_bytes()).hexdigest()[:8]}
        for pose, suffix in (("perched", ""), ("flight", "-2")):
            stale = OUT / f"{s}{suffix}.webp"
            if pose not in art and stale.exists():
                stale.unlink()  # e.g. an old painting, left over from before stickers only
        if not art:
            missing += 1
        t = {**gaps.get(sci, {}), **traits.get(s, {})}
        if t.get("family") in uk["families"]:
            t["familyEn"] = uk["families"][t["family"]]
        species.append({"sci": sci, "com": uk["species"].get(sci, com), "slug": s, "rank": rank, "art": art, **t})
    DATA.parent.mkdir(parents=True, exist_ok=True)
    DATA.write_text(json.dumps({"tz": "Africa/Kampala", "species": species}, ensure_ascii=False, indent=0), encoding="utf-8")
    icons()
    have = sum(1 for s in species if s["art"])
    print(f"{len(species)} species; art for {have} ({stickered} stickers; {made} converted, {kept} unchanged); {missing} without art yet; traits for {len(traits)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

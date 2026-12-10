"""Build panorama-art.zip: every stock panorama picture at 4x (crisp pixels), named as the module expects,
with a how-to. Run from the repo root: python3 dev/art-pack/build.py"""
import pathlib, zipfile, io
from PIL import Image

root = pathlib.Path(__file__).resolve().parents[2]


def files_list(root):
    """Every file in the pack and what it shows, from the module's own track data."""
    import json
    tracks = json.load(open(root / "data" / "tracks.json"))["tracks"]
    names = {p.stem for p in (root / "art" / "panorama").glob("*.png")}
    size = lambda n: "x".join(str(v * 4) for v in Image.open(root / "art" / "panorama" / f"{n}.png").size)
    out = ["ART PACK FILES", "==============", "", "Name it exactly like this to replace it. Sizes are the pack's (4x what the module draws).", ""]
    out += ["BACKGROUNDS (the town view, by the terrain of the settlement's hex)"]
    for n in sorted(x for x in names if x.startswith("bg-")):
        out.append(f"  {n}.png  {n[3:]} ({size(n)})")
    out += ["  water.png  the river along the bottom, for waterside settlements (%s)" % size("water"), ""]
    out += ["TRACK BUILDINGS (one per track, the stage it has reached)"]
    for t in tracks:
        if t["id"] in ("homes", "walls"):
            continue
        out.append(f"  {t['name']}")
        for i, st in enumerate(t["stages"]):
            n = f"{t['id']}-{i}"
            if n in names:
                out.append(f"    {n}.png  {st['name']}{' (starter)' if i == 0 else ''}")
        pin = t.get("pinnacle")
        if f"{t['id']}-pinnacle" in names:
            pname = pin.get("name") if isinstance(pin, dict) else "pinnacle"
            out.append(f"    {t['id']}-pinnacle.png  {pname} (pinnacle)")
    homes = next(t for t in tracks if t["id"] == "homes")
    out += ["", "HOUSES (the town is built from these, picked at random; change all of a stage to change its look)"]
    for i, st in enumerate(homes["stages"]):
        vs = sorted(x for x in names if x.startswith(f"homes-{i}-"))
        if vs:
            out.append(f"  {st['name']}: " + ", ".join(f"{v}.png" for v in vs))
    walls = next(t for t in tracks if t["id"] == "walls")
    out += ["", "WALLS (built from pieces: a repeated tile, end caps, towers, a keep)"]
    for i, st in enumerate(walls["stages"]):
        vs = sorted(x for x in names if x.startswith(f"walls-{i}-"))
        if vs:
            out.append(f"  {st['name']}: " + ", ".join(f"{v}.png" for v in vs))
    if "walls-pinnacle" in names:
        pin = walls.get("pinnacle")
        out.append(f"  {pin.get('name') if isinstance(pin, dict) else 'Pinnacle'}: walls-pinnacle.png")
    out += ["", "MAP TOKENS (the settlement on the Stolen Lands map, by its Homes; any size, drawn to fit the hex)"]
    for n, st in zip(["map-village", "map-town", "map-city", "map-metropolis"], homes["stages"]):
        out.append(f"  {n}.png  {st['name']}")
    return "\n".join(out) + "\n"
src = root / "art" / "panorama"
out = root / "panorama-art.zip"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.write(root / "dev" / "art-pack" / "HOW-TO.txt", "panorama-art/HOW-TO.txt")
    z.writestr("panorama-art/FILES.txt", files_list(root))
    for png in sorted(src.glob("*.png")):
        img = Image.open(png)
        big = img.resize((img.width * 4, img.height * 4), Image.NEAREST)
        buf = io.BytesIO()
        big.save(buf, "PNG", optimize=True)
        z.writestr(f"panorama-art/{png.name}", buf.getvalue())
    # The settlement tokens on the map, as they are (already large).
    for pic in sorted((root / "art" / "map").glob("map-*.webp")):
        buf = io.BytesIO()
        Image.open(pic).save(buf, "PNG")
        z.writestr(f"panorama-art/{pic.stem}.png", buf.getvalue())
print(out, out.stat().st_size)

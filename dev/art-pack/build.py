"""Build panorama-art.zip: every stock panorama picture at 4x (crisp pixels), named as the module expects,
with a how-to. Run from the repo root: python3 dev/art-pack/build.py"""
import pathlib, zipfile, io
from PIL import Image

root = pathlib.Path(__file__).resolve().parents[2]
src = root / "art" / "panorama"
out = root / "panorama-art.zip"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.write(root / "dev" / "art-pack" / "HOW-TO.txt", "panorama-art/HOW-TO.txt")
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

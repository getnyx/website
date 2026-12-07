"""Render the default Open Graph image (1200x630) from the brand tokens. Run: python3 -I scripts/make-og.py"""
import pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
BG, SURFACE, TEXT, MUTED, ACCENT = "#15130f", "#201d18", "#f4f2eb", "#a8a296", "#98b8a3"
SERIF = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"
SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"

img = Image.new("RGB", (1200, 630), BG)
d = ImageDraw.Draw(img)
d.rectangle([0, 600, 1200, 630], fill=ACCENT)
logo = Image.open(ROOT / "packages/ui/src/assets/logo.png").convert("RGBA").resize((112, 112), Image.LANCZOS)
# Black line art on transparency: recolour to the text colour for the dark card.
_, _, _, alpha = logo.split()
logo = Image.new("RGBA", logo.size, TEXT)
logo.putalpha(alpha)
img.paste(logo, (80, 80), logo)
d.text((216, 96), "Nyx", font=ImageFont.truetype(SERIF, 72), fill=TEXT)
d.text((80, 260), "Open-source static analysis that", font=ImageFont.truetype(SERIF, 58), fill=TEXT)
d.text((80, 332), "follows untrusted input to the sink.", font=ImageFont.truetype(SERIF, 58), fill=TEXT)
d.text((80, 470), "getnyx.io  ·  local-first  ·  published benchmarks", font=ImageFont.truetype(SANS, 30), fill=MUTED)
out = ROOT / "apps/marketing/public/og/default.png"
out.parent.mkdir(parents=True, exist_ok=True)
img.save(out, optimize=True)
print(out)

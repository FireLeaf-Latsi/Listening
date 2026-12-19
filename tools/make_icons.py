"""Generate icons for Bili Live Widget."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "assets"
OUT.mkdir(exist_ok=True)

S = 1024
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

# Rounded square gradient background.
bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
bd = ImageDraw.Draw(bg)
for y in range(S):
    t = y / (S - 1)
    r = round(10 + (0 - 10) * t)
    g = round(196 + (106 - 196) * t)
    b = round(240 + (193 - 240) * t)
    bd.line([(0, y), (S, y)], fill=(r, g, b, 255))
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([28, 28, S - 28, S - 28], radius=230, fill=255)
img.alpha_composite(Image.composite(bg, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask))

d = ImageDraw.Draw(img)
# Headphone band.
d.arc([200, 190, 824, 814], start=180, end=360, fill=(255, 255, 255, 255), width=64)
# Ear cups.
d.rounded_rectangle([158, 430, 298, 695], radius=56, fill=(255, 255, 255, 255))
d.rounded_rectangle([726, 430, 866, 695], radius=56, fill=(255, 255, 255, 255))
# Sound bars between cups.
for x, h, alpha in ((408, 48, 210), (472, 96, 255), (536, 138, 255), (600, 86, 255), (660, 46, 210)):
    d.rounded_rectangle([x - 15, 565 - h // 2, x + 15, 565 + h // 2], radius=15, fill=(255, 255, 255, alpha))

img.save(OUT / "icon.png")
img.resize((256, 256), Image.Resampling.LANCZOS).save(OUT / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
for size in (32, 48, 64, 128, 256):
    img.resize((size, size), Image.Resampling.LANCZOS).save(OUT / f"icon{size}.png")
# Tray icon: slightly transparent-friendly square with no tiny text.
img.resize((32, 32), Image.Resampling.LANCZOS).save(OUT / "tray.png")
print("icons written to", OUT)

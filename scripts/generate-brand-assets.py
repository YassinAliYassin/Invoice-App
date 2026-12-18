"""Generate PWA icons and the Open Graph image for the ZimInvoice mark.

Navy #10243a field, emerald #16a477 tile, white Z. Uses Inter, the same
face as the UI. Requires Pillow. Output is committed under public/.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / "public"
NAVY = (16, 36, 58)  # #10243a
EMERALD = (22, 164, 119)  # #16a477
WHITE = (255, 255, 255)
MIST = (159, 178, 193)  # #9fb2c1
FONT_BOLD = "/usr/share/fonts/truetype/macos/Inter-Bold.ttf"
FONT_MED = "/usr/share/fonts/truetype/macos/Inter-Medium.ttf"


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def glow(img, cx, cy, radius, color, strength):
    px = img.load()
    w, h = img.size
    x0, x1 = max(0, int(cx - radius)), min(w, int(cx + radius))
    y0, y1 = max(0, int(cy - radius)), min(h, int(cy + radius))
    for y in range(y0, y1):
        for x in range(x0, x1):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if d < radius:
                t = (1 - d / radius) ** 2
                px[x, y] = lerp(px[x, y], color, strength * t)


def paint_z(draw, box, font_size):
    font = ImageFont.truetype(FONT_BOLD, font_size)
    bbox = draw.textbbox((0, 0), "Z", font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = box[0] + (box[2] - box[0] - tw) / 2 - bbox[0]
    y = box[1] + (box[3] - box[1] - th) / 2 - bbox[1]
    # Inter's Z sits a hair high in the em box. Nudge it onto the tile's optical center.
    draw.text((x, y + font_size * 0.04), "Z", font=font, fill=WHITE)


def mark(size, tile_ratio):
    """Opaque navy square with a centered emerald tile and a white Z."""
    img = Image.new("RGB", (size, size), NAVY)
    tile = max(8, int(round(size * tile_ratio)))
    offset = (size - tile) // 2
    radius = max(2, int(round(tile * 0.30)))
    box = (offset, offset, offset + tile - 1, offset + tile - 1)
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle(box, radius=radius, fill=EMERALD)
    paint_z(draw, box, max(8, int(tile * 0.64)))
    return img


def og_image():
    img = Image.new("RGB", (1200, 630), NAVY)
    glow(img, 160, 200, 480, EMERALD, 0.28)
    glow(img, 1040, 80, 320, (14, 128, 93), 0.35)
    tile = mark(168, 0.72)
    img.paste(tile, (88, 186))
    draw = ImageDraw.Draw(img)
    draw.text((292, 196), "ZimInvoice", font=ImageFont.truetype(FONT_BOLD, 78), fill=WHITE)
    draw.text(
        (292, 304),
        "Quotes, tax invoices, and payroll estimates",
        font=ImageFont.truetype(FONT_MED, 32),
        fill=MIST,
    )
    draw.rounded_rectangle((292, 386, 436, 394), radius=4, fill=EMERALD)
    draw.text((88, 540), "ziminvoice.com", font=ImageFont.truetype(FONT_MED, 22), fill=MIST)
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    # Home-screen icons. The tile stays inside the iOS squircle.
    for size, name in (
        (512, "pwa-512.png"),
        (192, "pwa-192.png"),
        (180, "apple-touch-icon.png"),
    ):
        mark(size, 0.64).save(OUT / name, "PNG", optimize=True)
    # Maskable icons are cropped to a circle. Keep the tile inside the 80% safe zone.
    mark(512, 0.52).save(OUT / "pwa-maskable-512.png", "PNG", optimize=True)
    mark(32, 0.78).save(OUT / "favicon.png", "PNG", optimize=True)
    mark(64, 0.78).save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    og_image().save(OUT / "og.png", "PNG", optimize=True)
    print(f"Wrote brand assets to {OUT}")


if __name__ == "__main__":
    main()

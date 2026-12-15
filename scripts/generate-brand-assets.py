"""Generate PWA icons and the Open Graph image from the Invoicestack colours.

Uses the same ink, blue, and indigo as the sidebar mark, and the Inter font
already used in the UI. Requires Pillow. Output is committed under public/.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / "public"
BLUE = (37, 99, 235)  # #2563eb
BLUE_500 = (59, 130, 246)  # #3b82f6
INDIGO = (79, 70, 229)  # #4f46e5
INK = (11, 18, 32)  # #0b1220
SLATE = (148, 163, 184)  # #94a3b8
WHITE = (255, 255, 255)
FONT_BOLD = "/usr/share/fonts/truetype/macos/Inter-Bold.ttf"
FONT_MED = "/usr/share/fonts/truetype/macos/Inter-Medium.ttf"


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(size, c1, c2):
    img = Image.new("RGB", (size, size))
    px = img.load()
    span = 2 * (size - 1)
    for y in range(size):
        for x in range(size):
            px[x, y] = lerp(c1, c2, (x + y) / span)
    return img.convert("RGBA")


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def paint_i(draw, size, font_size, dy=0.03):
    font = ImageFont.truetype(FONT_BOLD, font_size)
    bbox = draw.textbbox((0, 0), "I", font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (size - tw) / 2 - bbox[0]
    y = (size - th) / 2 - bbox[1] - size * dy
    draw.text((x, y), "I", font=font, fill=WHITE)


def full_bleed(size):
    img = gradient(size, BLUE_500, INDIGO)
    paint_i(ImageDraw.Draw(img), size, int(size * 0.62))
    return img


def app_mark(size):
    img = gradient(size, BLUE_500, INDIGO)
    img.putalpha(rounded_mask(size, int(size * 0.24)))
    paint_i(ImageDraw.Draw(img), size, int(size * 0.58))
    return img


def maskable(size=512):
    canvas = Image.new("RGBA", (size, size), INK + (255,))
    mark = int(size * 0.62)
    logo = app_mark(mark)
    offset = (size - mark) // 2
    canvas.paste(logo, (offset, offset), logo)
    return canvas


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


def og_image():
    img = Image.new("RGB", (1200, 630), INK)
    glow(img, 180, 220, 520, BLUE, 0.55)
    glow(img, 1080, 60, 360, INDIGO, 0.4)
    mark = app_mark(148)
    img.paste(mark, (96, 196), mark)
    draw = ImageDraw.Draw(img)
    draw.text((280, 200), "Invoicestack", font=ImageFont.truetype(FONT_BOLD, 78), fill=WHITE)
    draw.text(
        (280, 308),
        "Modern invoices, quotations, and cash insights",
        font=ImageFont.truetype(FONT_MED, 32),
        fill=SLATE,
    )
    draw.rounded_rectangle((280, 390, 424, 398), radius=4, fill=BLUE)
    draw.text((96, 540), "ziminvoice.com", font=ImageFont.truetype(FONT_MED, 22), fill=(100, 116, 139))
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for size, name in (
        (512, "pwa-512.png"),
        (192, "pwa-192.png"),
        (180, "apple-touch-icon.png"),
        (32, "favicon.png"),
    ):
        full_bleed(size).save(OUT / name, "PNG", optimize=True)
    full_bleed(64).save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    maskable().save(OUT / "pwa-maskable-512.png", "PNG", optimize=True)
    og_image().save(OUT / "og.png", "PNG", optimize=True)
    print(f"Wrote brand assets to {OUT}")


if __name__ == "__main__":
    main()

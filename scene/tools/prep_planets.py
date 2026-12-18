"""Build assets/planets/* from the downloaded source maps.

Usage: python -I tools/prep_planets.py <download-dir> <assets/planets dir> [<contact-sheet.jpg>]
PIL + numpy only. All maps are equirectangular, longitude 0 at the centre, north up.
"""
import sys
from PIL import Image, ImageDraw
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
contact = sys.argv[3] if len(sys.argv) > 3 else None
Image.MAX_IMAGE_PIXELS = None


def rgb(name, size, out, q=89):
    im = Image.open(f"{src}/{name}").convert("RGB").resize(size, Image.LANCZOS)
    im.save(f"{dst}/{out}", quality=q, optimize=True, progressive=True)
    return im


def height(arr, size, out, lo=0.5, hi=99.5):
    """Robust percentile clip -> 8-bit grey PNG."""
    im = Image.fromarray(arr.astype(np.float32), "F").resize(size, Image.BOX if arr.shape[1] > size[0] else Image.BICUBIC)
    a = np.asarray(im, dtype=np.float32)
    p0, p1 = np.percentile(a, [lo, hi])
    a = np.clip((a - p0) / (p1 - p0), 0, 1)
    Image.fromarray((a * 255 + 0.5).astype(np.uint8), "L").save(f"{dst}/{out}", optimize=True)
    return p0, p1


made = []

# --- Luna (NASA SVS 4720, CGI Moon Kit) ---
luna = rgb("lroc_color_poles_8k.tif", (4096, 2048), "luna_albedo.jpg")
ldem = np.asarray(Image.open(f"{src}/ldem_16.tif"), dtype=np.float32)  # km, 5760x2880
p0, p1 = height(ldem, (2048, 1024), "luna_height.png")
print("luna height km clip", p0, p1)
made.append("luna_albedo.jpg")
made.append("luna_height.png")

# --- Marte ---
rgb("sss_8k_mars.jpg", (4096, 2048), "marte_albedo.jpg")
mola = np.fromfile(f"{src}/megt90n000eb.img", dtype=">i2").reshape(2880, 5760).astype(np.float32)  # metres, centre lon 180E
mola = np.roll(mola, 2880, axis=1)  # lon 0 at the centre
p0, p1 = height(mola, (2048, 1024), "marte_height.png")
print("marte height m clip", p0, p1)
made += ["marte_albedo.jpg", "marte_height.png"]

# --- Gas giants, clouds ---
rgb("sss_8k_jupiter.jpg", (4096, 2048), "jupiter_albedo.jpg")
rgb("sss_8k_saturn.jpg", (4096, 2048), "saturno_albedo.jpg")
rgb("sss_2k_neptune.jpg", (2048, 1024), "neptuno_albedo.jpg")
made += ["jupiter_albedo.jpg", "saturno_albedo.jpg", "neptuno_albedo.jpg"]

cl = Image.open(f"{src}/sss_8k_earth_clouds.jpg").convert("L").resize((4096, 2048), Image.LANCZOS)
cl.save(f"{dst}/tierra_clouds.jpg", quality=88, optimize=True, progressive=True)
made.append("tierra_clouds.jpg")

def fill_poles(im):
    """Mosaics have black no-data caps at the poles: fill them from the nearest valid rows."""
    a = np.asarray(im.convert("RGB"), dtype=np.float32)
    H, W, _ = a.shape
    from PIL import ImageFilter
    lum = np.asarray(im.convert("L").filter(ImageFilter.MedianFilter(5)), dtype=np.float32)
    bad = lum < 22
    for _ in range(3):  # grow by 3 px so ragged mosaic borders are swallowed
        bad = bad | np.roll(bad, 1, 0) | np.roll(bad, -1, 0)
    bad[0] = True
    bad[-1] = True
    out = a.copy()
    k = np.ones(81) / 81
    for rows in (range(0, H // 2), range(H - 1, H // 2 - 1, -1)):
        rows = list(rows)
        edge = np.zeros((W, 3), np.float32)
        filled = np.zeros(W, bool)
        # per column: contiguous bad run from the pole inwards
        run = np.zeros(W, bool)
        run[:] = True
        mask = np.zeros((H, W), bool)
        streak = np.zeros(W, int)  # cap ends after 4 consecutive good rows
        for r in rows:
            streak = np.where(lum[r] >= 22, streak + 1, 0)
            run &= streak < 10
            mask[r] = run & (bad[r] | (r < 6) | (r >= H - 8))  # outermost rows are a border line
        last = np.zeros(W, int)
        for x in range(W):
            rr = [r for r in rows if mask[r, x]]
            if not rr:
                continue
            nxt = rr[-1] + (1 if rows[0] == 0 else -1)
            lo, hi = sorted((nxt, min(max(nxt + (24 if rows[0] == 0 else -24), 0), H - 1)))
            edge[x] = a[lo:hi + 1, x].mean(0)
            filled[x] = True
        if filled.any():
            pad = np.concatenate([edge[-40:], edge, edge[:40]])
            sm = np.stack([np.convolve(pad[:, c], k, "valid") for c in range(3)], -1)
            for x in range(W):
                if filled[x]:
                    out[mask[:, x], x] = sm[x]
    return Image.fromarray(out.clip(0, 255).astype(np.uint8))


# --- Galilean moons (USGS Astrogeology, 1024x512 previews of the global mosaics) ---
for name, out in [("io_full.jpg", "io_albedo.jpg"), ("europa_1024.jpg", "europa_albedo.jpg"),
                  ("ganymede_1024.jpg", "ganymedes_albedo.jpg"), ("callisto_1024.jpg", "calisto_albedo.jpg")]:
    im = Image.open(f"{src}/{name}").convert("RGB").resize((1024, 512), Image.LANCZOS)
    if name != "io_full.jpg":
        im = fill_poles(im)
    im.save(f"{dst}/{out}", quality=90, optimize=True, progressive=True)
    made.append(out)

# --- Saturn rings: SSS strip -> 2048x16 RGBA, x = radius 74 500..140 220 km ---
RIN, ROUT = 74500.0, 140220.0
ring = np.asarray(Image.open(f"{src}/sss_8k_saturn_ring_alpha.png").convert("RGBA"), dtype=np.float64) / 255.0
a = ring[..., 3]
pm = ring[..., :3] * a[..., None]  # premultiply (rgb under alpha 0 is garbage)
pm = pm.mean(0)
al = a.mean(0)
# The strip's linear radius map was fitted to the B-ring outer edge (117 507 km),
# the A-ring outer edge (136 775 km) and the B-ring inner edge (91 975 km): see ASSETS.md.
RAD_SLOPE, RAD_OFF = 8.30857950, 72927.97177
xs = np.arange(2048)
rad = RIN + (ROUT - RIN) * (xs + 0.5) / 2048
sx = (rad - RAD_OFF) / RAD_SLOPE
ok = (sx >= 0) & (sx <= len(al) - 1)
sxc = np.clip(sx, 0, len(al) - 1)
A = np.where(ok, np.interp(sxc, np.arange(len(al)), al), 0.0)
C = np.stack([np.interp(sxc, np.arange(len(al)), pm[:, k]) for k in range(3)], -1)
C = np.where(A[:, None] > 1e-3, C / np.maximum(A[:, None], 1e-3), 0.0)
out = np.concatenate([C, A[:, None]], -1)
out = np.repeat(out[None], 16, axis=0)
Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(f"{dst}/saturno_rings.png", optimize=True)
made.append("saturno_rings.png")

# --- Contact sheet ---
if contact:
    th = []
    for f in made:
        im = Image.open(f"{dst}/{f}")
        if f == "saturno_rings.png":
            bg = Image.new("RGBA", im.size, (20, 20, 30, 255))
            im = Image.alpha_composite(bg, im).convert("RGB").resize((512, 128))
            im = im.resize((512, 128))
            canvas = Image.new("RGB", (512, 256))
            canvas.paste(im.resize((512, 128)), (0, 0))
            im = canvas
        im = im.convert("RGB")
        im.thumbnail((512, 256))
        c = Image.new("RGB", (512, 276), (0, 0, 0))
        c.paste(im, (0, 20))
        ImageDraw.Draw(c).text((4, 4), f, fill=(255, 255, 0))
        th.append(c)
    cols = 4
    rows = (len(th) + cols - 1) // cols
    sheet = Image.new("RGB", (512 * cols, 276 * rows))
    for i, t in enumerate(th):
        sheet.paste(t, ((i % cols) * 512, (i // cols) * 276))
    sheet.save(contact, quality=88)
print("done", made)

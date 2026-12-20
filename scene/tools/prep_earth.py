import sys
from PIL import Image, ImageFilter
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
Image.MAX_IMAGE_PIXELS = None
W, H = 4096, 2048

day = Image.open(f"{src}/day.jpg").convert("RGB").resize((W, H), Image.LANCZOS)
day.save(f"{dst}/day.jpg", quality=88, optimize=True, progressive=True)

# Ocean mask from the bathymetry-shaded Blue Marble: water is blue-dominant.
a = np.asarray(day.resize((2048, 1024), Image.LANCZOS)).astype(np.float32) / 255.0
r, g, b = a[..., 0], a[..., 1], a[..., 2]
water = (b > r * 1.25) & (b > g * 0.95) & ((r + g + b) / 3 < 0.45)
m = Image.fromarray((water * 255).astype(np.uint8), "L").filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(0.8))
m.save(f"{dst}/ocean.png", optimize=True)

night = Image.open(f"{src}/night.jpg").convert("L").resize((W, H), Image.LANCZOS)
night.save(f"{dst}/night.jpg", quality=90, optimize=True, progressive=True)
print("ok", np.mean(water))

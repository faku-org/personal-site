"""Build assets/sky/*.webp from the downloaded NASA SVS 4851 Deep Star Maps 2020.

Usage: python -I tools/prep_sky.py <download-dir> <assets/sky dir>
Needs ffmpeg on PATH (decodes the HDR EXR to linear float RGB), PIL + numpy.
The EXR is linear light; the NASA print JPG is simply linear -> sRGB, which is
what we do here (clipped at 1.0) before 8-bit WebP.
"""

import os
import subprocess
import sys

import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)


def convert(name, w, h, out, q):
    raw = os.path.join(src, f"{name}.f32")
    subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            os.path.join(src, f"{name}.exr"),
            "-f",
            "rawvideo",
            "-pix_fmt",
            "gbrpf32le",
            raw,
        ],
        check=True,
    )
    a = np.memmap(raw, dtype=np.float32, mode="r", shape=(3, h, w))
    u8 = np.empty((h, w, 3), np.uint8)
    for y0 in range(0, h, 256):
        y1 = min(h, y0 + 256)
        lin = np.stack([a[2, y0:y1], a[0, y0:y1], a[1, y0:y1]], -1)  # G,B,R -> RGB
        c = np.clip(lin, 0, 1)
        s = np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.power(c, 1 / 2.4) - 0.055)
        u8[y0:y1] = (s * 255 + 0.5).astype(np.uint8)
    os.remove(raw)
    Image.fromarray(u8, "RGB").save(os.path.join(dst, out), "WEBP", quality=q, method=4)
    print(
        out,
        Image.open(os.path.join(dst, out)).size,
        os.path.getsize(os.path.join(dst, out)),
    )


convert("starmap_2020_8k", 8192, 4096, "starmap_8k.webp", 84)
convert("starmap_2020_4k", 4096, 2048, "starmap_4k.webp", 85)

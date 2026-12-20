// Texture packing shared by the renderer (main thread, bake) and the decode worker: CPU mip chains
// and the channel layouts the shaders expect. Pure: no WebGPU, no DOM.

export interface MipLevel {
  w: number
  h: number
  data: Uint8Array
}

// CPU box-filter mip chain (bytes per texel = channels). Level 0 is `data` itself.
export function mipChain(data: Uint8Array, w: number, h: number, ch: number): MipLevel[] {
  const levels: MipLevel[] = [{ w, h, data }]
  let cw = w
  let chh = h
  let cur = data
  while (cw > 1 || chh > 1) {
    const nw = Math.max(1, cw >> 1)
    const nh = Math.max(1, chh >> 1)
    const out = new Uint8Array(nw * nh * ch)
    for (let y = 0; y < nh; y++) {
      const y0 = Math.min(y * 2, chh - 1)
      const y1 = Math.min(y * 2 + 1, chh - 1)
      for (let x = 0; x < nw; x++) {
        const x0 = Math.min(x * 2, cw - 1)
        const x1 = Math.min(x * 2 + 1, cw - 1)
        for (let c = 0; c < ch; c++) {
          out[(y * nw + x) * ch + c] =
            (cur[(y0 * cw + x0) * ch + c]! +
              cur[(y0 * cw + x1) * ch + c]! +
              cur[(y1 * cw + x0) * ch + c]! +
              cur[(y1 * cw + x1) * ch + c]! +
              2) >>
            2
        }
      }
    }
    levels.push({ w: nw, h: nh, data: out })
    cw = nw
    chh = nh
    cur = out
  }
  return levels
}

// First channel of a decoded RGBA image (greyscale maps such as the cloud layer).
export function packGrey(rgba: Uint8Array, w: number, h: number) {
  const r = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) r[i] = rgba[i * 4]!
  return { width: w, height: h, r }
}

// Split decoded RGBA images into the renderer's packed layout:
// day RGB + night-lights luminance in A; ocean mask as one channel.
export function packEarth(
  day: Uint8Array,
  night: Uint8Array,
  w: number,
  h: number,
  ocean: Uint8Array,
  ow: number,
  oh: number,
) {
  const rgba = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = day[i * 4]!
    rgba[i * 4 + 1] = day[i * 4 + 1]!
    rgba[i * 4 + 2] = day[i * 4 + 2]!
    rgba[i * 4 + 3] = night[i * 4]!
  }
  const r = new Uint8Array(ow * oh)
  for (let i = 0; i < ow * oh; i++) r[i] = ocean[i * 4]!
  return { day: { width: w, height: h, rgba }, ocean: { width: ow, height: oh, r } }
}

/**
 * The top scrim of the reading pages: a soft darkening of the sky under the top bar plus a progressive
 * blur, so text that scrolls under the bar softens away instead of meeting a hard edge. The blur is a
 * stack of sibling layers, each stronger and masked to a band nearer the top (a backdrop-filter nested
 * in another one would only see its parent, so the layers must not nest).
 */
export default function TopVeil() {
  return (
    <div className="top-veil" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  )
}

/** Private editor coordinates in CSS pixels. No document or presentation state. */
export type OverlayPoint = Readonly<{ x: number; y: number }>
export type OverlaySize = Readonly<{ width: number; height: number }>

/** Clamp the overlay to its own workspace, not the browser window. */
export function clampOverlayPosition(
  point: OverlayPoint,
  workspace: OverlaySize,
  overlay: OverlaySize,
): OverlayPoint {
  const dimension = (n: number) => Number.isFinite(n) ? Math.max(0, n) : 0
  const limit = (n: number, max: number) => Math.min(max, Math.max(0, Number.isFinite(n) ? n : 0))
  return {
    x: limit(point.x, Math.max(0, dimension(workspace.width) - dimension(overlay.width))),
    y: limit(point.y, Math.max(0, dimension(workspace.height) - dimension(overlay.height))),
  }
}

/** Preserve the grab point while the pointer moves; do not change canvas coordinates. */
export function overlayDragPosition(
  pointer: OverlayPoint,
  grab: OverlayPoint,
  workspace: OverlaySize,
  overlay: OverlaySize,
): OverlayPoint {
  return clampOverlayPosition({ x: pointer.x - grab.x, y: pointer.y - grab.y }, workspace, overlay)
}

export function overlayKeyboardPosition(
  current: OverlayPoint,
  key: string,
  workspace: OverlaySize,
  overlay: OverlaySize,
  step = 16,
): OverlayPoint | null {
  const delta: Record<string, OverlayPoint> = {
    ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 },
    ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step },
  }
  if (!Object.prototype.hasOwnProperty.call(delta, key)) return null
  return clampOverlayPosition({ x: current.x + delta[key].x, y: current.y + delta[key].y }, workspace, overlay)
}

/** Intersect the workspace's visible padding box with the visual viewport.
 * Values are local CSS pixels, not persisted document coordinates.
 */
export function visibleOverlayBounds(
  workspace: OverlaySize, viewportOrigin: OverlayPoint, viewport: OverlaySize,
  scroll: OverlayPoint = {x:0,y:0},
): (OverlayPoint & OverlaySize) | null {
  const x=Math.max(scroll.x,viewportOrigin.x),y=Math.max(scroll.y,viewportOrigin.y)
  const right=Math.min(scroll.x+workspace.width,viewportOrigin.x+viewport.width)
  const bottom=Math.min(scroll.y+workspace.height,viewportOrigin.y+viewport.height)
  if (![x,y,right,bottom].every(Number.isFinite)||right<=x||bottom<=y)return null
  return {x,y,width:right-x,height:bottom-y}
}

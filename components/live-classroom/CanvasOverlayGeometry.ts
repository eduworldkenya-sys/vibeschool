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

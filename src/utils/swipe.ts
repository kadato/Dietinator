export const SWIPE_THRESHOLD_PX = 24

export function getSwipeDirection(dx: number, dy: number): "left" | "right" | null {
  if (Math.abs(dx) < SWIPE_THRESHOLD_PX) return null
  if (Math.abs(dx) < Math.abs(dy)) return null
  return dx < 0 ? "left" : "right"
}

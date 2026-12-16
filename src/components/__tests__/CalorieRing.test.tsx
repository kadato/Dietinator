import { createSwipeGesture, ringSegments } from "@/components/CalorieRing"

const SEGMENT_COLORS = { protein: "#p", carbs: "#c", fat: "#f" }

jest.mock("@/hooks/useTheme", () => ({ useTheme: jest.fn() }))

type TestGesture = {
  config: { runOnJS: boolean }
  handlers: {
    onEnd: (event: { translationX: number; translationY: number }) => void
  }
}

function gestureFor(onSwipeLeft: () => void, onSwipeRight: () => void): TestGesture {
  return createSwipeGesture(onSwipeLeft, onSwipeRight) as unknown as TestGesture
}

describe("CalorieRing swipe gesture", () => {
  it("configures the gesture with runOnJS(true) and triggers navigation on swipe", () => {
    const onSwipeLeft = jest.fn()
    const onSwipeRight = jest.fn()
    const gesture = gestureFor(onSwipeLeft, onSwipeRight)

    expect(gesture.config.runOnJS).toBe(true)

    // Trigger onEnd with left swipe (dx = -50, dy = 0)
    gesture.handlers.onEnd({ translationX: -50, translationY: 0 })
    expect(onSwipeLeft).toHaveBeenCalledTimes(1)
    expect(onSwipeRight).not.toHaveBeenCalled()

    // Trigger onEnd with right swipe (dx = 50, dy = 0)
    gesture.handlers.onEnd({ translationX: 50, translationY: 0 })
    expect(onSwipeRight).toHaveBeenCalledTimes(1)
  })
})

describe("ringSegments", () => {
  it("returns nothing at zero fill", () => {
    expect(ringSegments(0, 40, 30, true, SEGMENT_COLORS, 3)).toEqual([])
  })

  it("cuts the given gap between macro segments and keeps raw offsets", () => {
    const segments = ringSegments(300, 40, 30, true, SEGMENT_COLORS, 3)
    expect(segments).toEqual([
      { len: 117, color: "#p", offset: 0 },
      { len: 87, color: "#c", offset: 120 },
      { len: 90, color: "#f", offset: 210 },
    ])
  })

  it("drops a segment too small to show past its gap", () => {
    const segments = ringSegments(300, 0.5, 50, true, SEGMENT_COLORS, 3)
    expect(segments.map((s) => s.color)).toEqual(["#c", "#f"])
  })

  it("renders one ungapped segment when no macros are logged", () => {
    expect(ringSegments(120, 0, 0, false, SEGMENT_COLORS, 3)).toEqual([
      { len: 120, color: "#p", offset: 0 },
    ])
  })
})

describe("CalorieRing swipe gesture, small gestures", () => {
  it("does not trigger swipe callbacks on small or vertical gestures", () => {
    const onSwipeLeft = jest.fn()
    const onSwipeRight = jest.fn()
    const gesture = gestureFor(onSwipeLeft, onSwipeRight)

    // Small swipe below threshold
    gesture.handlers.onEnd({ translationX: -10, translationY: 0 })
    expect(onSwipeLeft).not.toHaveBeenCalled()
    expect(onSwipeRight).not.toHaveBeenCalled()

    // Mostly vertical gesture
    gesture.handlers.onEnd({ translationX: 30, translationY: 60 })
    expect(onSwipeLeft).not.toHaveBeenCalled()
    expect(onSwipeRight).not.toHaveBeenCalled()
  })
})

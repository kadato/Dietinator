import { createSwipeGesture } from "@/components/CalorieRing"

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

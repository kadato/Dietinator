import React from "react"
import { act, fireEvent, render } from "@testing-library/react-native"
import { NumberStepper } from "@/components/NumberStepper"
import { useTheme } from "@/hooks/useTheme"

jest.mock("@/hooks/useTheme", () => ({
  useTheme: jest.fn(),
}))

const mockUseTheme = useTheme as jest.MockedFunction<typeof useTheme>

describe("NumberStepper", () => {
  beforeEach(() => {
    mockUseTheme.mockReturnValue({
      colors: {
        primary: "#10b981",
        surface: "#1f2937",
        surfaceAlt: "#111827",
        border: "#374151",
        text: "#ffffff",
        textMuted: "#9ca3af",
      } as any,
      colorScheme: "dark",
      isDark: true,
    })
  })

  it("renders input value and fires onChangeText", async () => {
    const onChangeText = jest.fn()
    const screen = await render(
      <NumberStepper value="150" onChangeText={onChangeText} accessibilityLabel="Amount in g" />,
    )

    const input = screen.getByLabelText("Amount in g")
    expect(input.props.value).toBe("150")

    await act(async () => {
      fireEvent.changeText(input, "200")
    })
    expect(onChangeText).toHaveBeenCalledWith("200")
  })

  it("steps value up and down", async () => {
    const onChangeText = jest.fn()
    const screen = await render(
      <NumberStepper
        value="100"
        onChangeText={onChangeText}
        step={10}
        accessibilityLabel="Amount in g"
      />,
    )

    const plus = screen.getByTestId("stepper-plus")
    await act(async () => {
      fireEvent.press(plus)
    })
    expect(onChangeText).toHaveBeenCalledWith("110")

    const minus = screen.getByTestId("stepper-minus")
    await act(async () => {
      fireEvent.press(minus)
    })
    expect(onChangeText).toHaveBeenCalledWith("90")
  })

  it("tracks focus and blur events", async () => {
    const onFocus = jest.fn()
    const onBlur = jest.fn()
    const screen = await render(
      <NumberStepper
        value="100"
        onChangeText={jest.fn()}
        accessibilityLabel="Amount in g"
        onFocus={onFocus}
        onBlur={onBlur}
      />,
    )

    const input = screen.getByLabelText("Amount in g")
    await act(async () => {
      fireEvent(input, "focus")
    })
    expect(onFocus).toHaveBeenCalledTimes(1)

    await act(async () => {
      fireEvent(input, "blur")
    })
    expect(onBlur).toHaveBeenCalledTimes(1)
  })

  it("selects the full value on focus and clears the selection on edit", async () => {
    const onChangeText = jest.fn()
    const screen = await render(
      <NumberStepper value="100" onChangeText={onChangeText} accessibilityLabel="Amount in g" />,
    )

    const input = screen.getByLabelText("Amount in g")
    await act(async () => {
      fireEvent(input, "focus")
    })
    expect(input.props.selection).toEqual({ start: 0, end: 3 })

    // The first typed digit must reach `onChangeText`. A native select-all
    // applied on the next layout pass would replace it.
    await act(async () => {
      fireEvent.changeText(input, "7")
    })
    expect(onChangeText).toHaveBeenLastCalledWith("7")
    expect(input.props.selection).toBeUndefined()
  })

  it("does not clamp typed text to min", async () => {
    const onChangeText = jest.fn()
    const screen = await render(
      <NumberStepper
        value="0"
        min={500}
        step={50}
        onChangeText={onChangeText}
        accessibilityLabel="Calories"
      />,
    )

    const input = screen.getByLabelText("Calories")
    await act(async () => {
      fireEvent.changeText(input, "2")
    })
    // Typing the first digit of 2000 must not be replaced by the minimum.
    expect(onChangeText).toHaveBeenLastCalledWith("2")
  })

  it("validates numeric input without clearing on leading or duplicate dots", async () => {
    const onChangeText = jest.fn()
    const screen = await render(
      <NumberStepper value="1.5" onChangeText={onChangeText} accessibilityLabel="Amount" />,
    )
    const input = screen.getByLabelText("Amount")

    await act(async () => {
      fireEvent.changeText(input, "1.5.")
    })
    expect(onChangeText).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.changeText(input, "12a")
    })
    expect(onChangeText).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.changeText(input, ".")
    })
    expect(onChangeText).toHaveBeenCalledWith(".")
  })

  it("allows clearing when restoreOnEmpty is false and restores when true", async () => {
    const onClearable = jest.fn()
    const s1 = await render(
      <NumberStepper value="25" onChangeText={onClearable} accessibilityLabel="Protein" />,
    )
    const input1 = s1.getByLabelText("Protein")
    await act(async () => {
      fireEvent(input1, "focus")
    })
    await s1.rerender(
      <NumberStepper value="" onChangeText={onClearable} accessibilityLabel="Protein" />,
    )
    await act(async () => {
      fireEvent(input1, "blur")
    })
    expect(onClearable).not.toHaveBeenCalled()

    const onRequired = jest.fn()
    const s2 = await render(
      <NumberStepper
        value="25"
        onChangeText={onRequired}
        restoreOnEmpty
        accessibilityLabel="Amount"
      />,
    )
    const input2 = s2.getByLabelText("Amount")
    await act(async () => {
      fireEvent(input2, "focus")
    })
    await s2.rerender(
      <NumberStepper
        value=""
        onChangeText={onRequired}
        restoreOnEmpty
        accessibilityLabel="Amount"
      />,
    )
    await act(async () => {
      fireEvent(input2, "blur")
    })
    expect(onRequired).toHaveBeenCalledWith("25")
  })

  it("includes the field accessibilityLabel in the plus and minus labels and stops repeat at min", async () => {
    jest.useFakeTimers()
    try {
      const onChangeText = jest.fn()
      const screen = await render(
        <NumberStepper
          value="2"
          min={0}
          step={1}
          onChangeText={onChangeText}
          accessibilityLabel="Calories"
        />,
      )
      const minus = screen.getByLabelText("Decrease Calories")
      expect(screen.getByLabelText("Increase Calories")).toBeTruthy()

      await act(async () => {
        fireEvent(minus, "longPress")
      })
      await act(async () => {
        jest.advanceTimersByTime(500)
      })
      expect(onChangeText).toHaveBeenCalledTimes(2)
      expect(onChangeText.mock.calls.map((c) => c[0])).toEqual(["1", "0"])
    } finally {
      jest.useRealTimers()
    }
  })
})

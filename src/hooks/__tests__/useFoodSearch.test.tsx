import { act, renderHook } from "@testing-library/react-native"
import { clearFoodSearchRemoteCache, useFoodSearch } from "@/hooks/useFoodSearch"
import { searchLocalFoods } from "@/db/food-cache"
import { searchFoodsRemote } from "@/services/yazio/foods"
import type { SearchFoodResult } from "@/types"

const mockSetYazioAvailable = jest.fn()

jest.mock("@/context/AppContext", () => ({
  useApp: () => ({ setYazioAvailable: mockSetYazioAvailable }),
}))

jest.mock("@/db/food-cache", () => ({
  searchLocalFoods: jest.fn(),
}))

jest.mock("@/services/yazio/foods", () => ({
  searchFoodsRemote: jest.fn(),
}))

const mockSearchLocal = searchLocalFoods as jest.MockedFunction<typeof searchLocalFoods>
const mockSearchRemote = searchFoodsRemote as jest.MockedFunction<typeof searchFoodsRemote>

const food = (id: string, name: string): SearchFoodResult => ({
  product_id: id,
  name,
  producer: "",
  nutrients: { kcal: 100, protein: 10, carbs: 10, fat: 2 },
  serving: { serving: "100 g", amount: 100, serving_quantity: 100 },
  base_unit: "g",
  is_verified: true,
})

describe("useFoodSearch", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    clearFoodSearchRemoteCache()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("renders local matches before remote finishes and keeps remoteLoading true until resolved", async () => {
    mockSearchLocal.mockResolvedValue([food("local-1", "Chicken Breast")])
    let resolveRemote: (items: SearchFoodResult[]) => void = () => undefined
    mockSearchRemote.mockImplementation(
      () =>
        new Promise<SearchFoodResult[]>((resolve) => {
          resolveRemote = resolve
        }),
    )

    const { result } = await renderHook(
      ({ q }: { q: string }) =>
        useFoodSearch(q, { localDebounceMs: 40, remoteDebounceMs: 180, cacheScope: "HU" }),
      { initialProps: { q: "chicken" } },
    )

    expect(result.current.remoteLoading).toBe(true)

    await act(async () => {
      jest.advanceTimersByTime(45)
      await Promise.resolve()
    })

    expect(result.current.foods.map((f) => f.product_id)).toEqual(["local-1"])
    expect(result.current.remoteLoading).toBe(true)

    await act(async () => {
      jest.advanceTimersByTime(140)
      await Promise.resolve()
    })
    expect(mockSearchRemote).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveRemote([food("remote-1", "Chicken Thigh")])
      await Promise.resolve()
    })

    expect(result.current.foods.map((f) => f.product_id)).toEqual(["local-1", "remote-1"])
    expect(result.current.remoteLoading).toBe(false)
    expect(mockSetYazioAvailable).toHaveBeenCalledWith(true)
  })

  it("serves exact cached remote matches without refetching and isolates by cacheScope", async () => {
    mockSearchLocal.mockResolvedValue([])
    mockSearchRemote.mockResolvedValue([food("r1", "Oats"), food("r2", "Oat Milk")])

    const { result, rerender } = await renderHook(
      ({ q, scope }: { q: string; scope: string }) =>
        useFoodSearch(q, { localDebounceMs: 40, remoteDebounceMs: 180, cacheScope: scope }),
      { initialProps: { q: "oat", scope: "HU" } },
    )

    await act(async () => {
      jest.advanceTimersByTime(200)
      await Promise.resolve()
    })
    expect(mockSearchRemote).toHaveBeenCalledTimes(1)
    expect(result.current.foods.map((f) => f.product_id)).toEqual(["r1", "r2"])

    // Typing a longer query immediately prefix-filters cached remote results.
    mockSearchRemote.mockImplementation(() => new Promise(() => {}))
    await rerender({ q: "oat milk", scope: "HU" })
    expect(result.current.foods.map((f) => f.product_id)).toEqual(["r2"])
    expect(result.current.remoteLoading).toBe(true)

    // Backspacing to "oat" hits the exact cache with zero extra network call.
    await rerender({ q: "oat", scope: "HU" })
    expect(result.current.remoteLoading).toBe(false)
    expect(result.current.foods.map((f) => f.product_id)).toEqual(["r1", "r2"])
    expect(mockSearchRemote).toHaveBeenCalledTimes(1)

    // Switching country scope bypasses the HU cache entry and refetches.
    mockSearchRemote.mockResolvedValueOnce([food("de-1", "Haferflocken")])
    await rerender({ q: "oat", scope: "DE" })
    await act(async () => {
      jest.advanceTimersByTime(200)
      await Promise.resolve()
    })
    expect(mockSearchRemote).toHaveBeenCalledTimes(2)
  })

  it("aborts an in-flight remote request when the query changes", async () => {
    mockSearchLocal.mockResolvedValue([])
    let capturedSignal: AbortSignal | undefined
    mockSearchRemote.mockImplementation((_q, _u, opts) => {
      capturedSignal = opts?.signal
      return new Promise(() => {})
    })

    const { rerender } = await renderHook(
      ({ q }: { q: string }) => useFoodSearch(q, { localDebounceMs: 20, remoteDebounceMs: 100 }),
      { initialProps: { q: "chi" } },
    )

    await act(async () => {
      jest.advanceTimersByTime(120)
      await Promise.resolve()
    })
    expect(capturedSignal?.aborted).toBe(false)

    await rerender({ q: "chicken" })
    expect(capturedSignal?.aborted).toBe(true)
  })

  it("clears results immediately when query becomes empty", async () => {
    mockSearchLocal.mockResolvedValue([food("a", "Apple")])
    mockSearchRemote.mockResolvedValue([])

    const { result, rerender } = await renderHook(
      ({ q }: { q: string }) => useFoodSearch(q, { localDebounceMs: 20, remoteDebounceMs: 100 }),
      { initialProps: { q: "apple" } },
    )

    await act(async () => {
      jest.advanceTimersByTime(120)
      await Promise.resolve()
    })
    expect(result.current.foods).toHaveLength(1)

    await rerender({ q: "" })
    expect(result.current.foods).toEqual([])
    expect(result.current.remoteLoading).toBe(false)
  })
})

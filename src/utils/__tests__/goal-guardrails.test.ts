import {
  classifyBudget,
  classifyMacro,
  computeBmi,
  evaluateGoal,
  numberModeView,
  shouldOfferLowIntakeCheckIn,
} from "../goal-guardrails"

describe("goal-guardrails", () => {
  describe("evaluateGoal", () => {
    it("warns without blocking goals under 1,200 kcal", () => {
      const res = evaluateGoal(1000)
      expect(res.blocked).toBe(false)
      expect(res.requiresConfirmation).toBe(false)
      expect(res.messages[0].code).toBe("below_floor")
      expect(res.messages[0].severity).toBe("warn")
    })

    it("adds an info note without blocking for 1,200 to 1,499 kcal", () => {
      const res = evaluateGoal(1300)
      expect(res.blocked).toBe(false)
      expect(res.requiresConfirmation).toBe(false)
      expect(res.messages[0].code).toBe("low_confirm")
      expect(res.messages[0].severity).toBe("info")
    })

    it("allows 1,800 kcal cleanly", () => {
      const res = evaluateGoal(1800)
      expect(res.blocked).toBe(false)
      expect(res.requiresConfirmation).toBe(false)
      expect(res.messages).toEqual([])
    })

    it("warns on target weight BMI below 18.5", () => {
      expect(computeBmi(48, 170)).toBe(16.6)
      const res = evaluateGoal(1800, { heightCm: 170, targetWeightKg: 48 })
      expect(res.blocked).toBe(false)
      expect(res.messages.some((m) => m.code === "target_bmi_low")).toBe(true)
    })

    it("warns on deficit above 1,000 kcal vs estimated maintenance", () => {
      const res = evaluateGoal(1500, { estimatedMaintenanceKcal: 2600 })
      expect(res.messages.some((m) => m.code === "large_deficit")).toBe(true)
    })
  })

  describe("classifyBudget", () => {
    it("returns neutral left state", () => {
      const res = classifyBudget(1200, 2000)
      expect(res.status).toBe("left")
      expect(res.tone).toBe("neutral")
      expect(res.headline).toBe("800 kcal left")
    })

    it("uses warning tone (never danger) when over by 1 kcal", () => {
      const res = classifyBudget(2001, 2000)
      expect(res.status).toBe("over")
      expect(res.tone).toBe("warning")
      expect(res.note).toBe("One day is one data point. Logging still counts.")
    })

    it("uses warning tone when over by 102 kcal", () => {
      const res = classifyBudget(2102, 2000)
      expect(res.status).toBe("over")
      expect(res.tone).toBe("warning")
      expect(res.headline).toBe("Over by 102 kcal")
    })
  })

  describe("classifyMacro", () => {
    it("treats protein over target as goal met (positive)", () => {
      const res = classifyMacro("Protein", 165, 150)
      expect(res.status).toBe("met")
      expect(res.tone).toBe("positive")
    })

    it("treats carbs and fat over target as warning (never danger)", () => {
      expect(classifyMacro("Carbs", 220, 200).tone).toBe("warning")
      expect(classifyMacro("Fat", 80, 65).tone).toBe("warning")
    })
  })

  describe("numberModeView", () => {
    it("hides calorie numbers when enabled", () => {
      const res = numberModeView(true, ["Breakfast", "Lunch"], 4)
      expect(res.hidden).toBe(true)
      expect(res.summary).toBe("2 of 4 meals logged: breakfast, lunch")
    })
  })

  describe("shouldOfferLowIntakeCheckIn", () => {
    it("fires after 3 logged days averaging below 1,200 kcal", () => {
      const days = [
        { date: "2026-12-01", kcal: 900 },
        { date: "2026-12-02", kcal: 1000 },
        { date: "2026-12-03", kcal: 1100 },
      ]
      expect(shouldOfferLowIntakeCheckIn(days, false)).toBe(true)
      expect(shouldOfferLowIntakeCheckIn(days, true)).toBe(false)
    })

    it("ignores blank days instead of counting them as zero", () => {
      const days = [
        { date: "2026-12-01", kcal: 1800 },
        { date: "2026-12-02", kcal: 0 },
        { date: "2026-12-03", kcal: 0 },
        { date: "2026-12-04", kcal: 1900 },
        { date: "2026-12-05", kcal: 1100 },
      ]
      expect(shouldOfferLowIntakeCheckIn(days, false)).toBe(false)
    })
  })
})

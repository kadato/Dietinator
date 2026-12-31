import { computePersonalBestStreak, getMissingRecentDays } from "@/utils/adherence"
import { buildAdherenceCalendar, buildWhatChangedSentence } from "@/utils/stats-insights"
import { estimateMaintenanceTdee, estimateMifflinStJeorRmr } from "@/utils/tdee"
import { summarizeBackupPayload } from "@/services/backup"
import { classifyPendingRisk } from "@/components/ai-summary"

describe("research feature helpers", () => {
  describe("adherence extensions", () => {
    it("computes personal best streak up to today", () => {
      const dates = [
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
        "2026-12-10",
        "2026-12-11",
        "2026-12-20", // future relative to todayKey below
      ]
      expect(computePersonalBestStreak(dates, "2026-12-15")).toBe(4)
      expect(computePersonalBestStreak([], "2026-12-15")).toBe(0)
    })

    it("returns missing recent days excluding skipped and today", () => {
      const logged = ["2026-12-14", "2026-12-12"]
      const skipped = ["2026-12-13"]
      expect(getMissingRecentDays(logged, skipped, "2026-12-15", 4)).toEqual(["2026-12-11"])
    })
  })

  describe("stats insights", () => {
    it("builds a concise what-changed sentence", () => {
      const sentence = buildWhatChangedSentence({
        thisWeek: {
          from: "2026-12-09",
          to: "2026-12-15",
          loggedDays: 6,
          avgKcal: 1850,
          avgWaterMl: 2400,
          weightChangeKg: -0.4,
          weighIns: 4,
        },
        lastWeek: {
          from: "2026-12-02",
          to: "2026-12-08",
          loggedDays: 5,
          avgKcal: 2000,
          avgWaterMl: 2100,
          weightChangeKg: -0.1,
          weighIns: 3,
        },
        kcalDelta: -150,
        kcalDeltaPct: -8,
        waterDeltaMl: 300,
        weightChangeDeltaKg: -0.3,
      })
      expect(sentence).toContain("Logged 6 of 7 days")
      expect(sentence).toContain("down 150 kcal")
      expect(sentence).toContain("water up 300 ml/day")
      expect(sentence).toContain("-0.4 kg")
    })

    it("builds a 12-week adherence calendar with text glyphs", () => {
      const cells = buildAdherenceCalendar(
        [{ date: "2026-12-15", kcal: 1900 }],
        ["2026-12-14"],
        "2026-12-15",
        12,
      )
      expect(cells).toHaveLength(84)
      expect(cells[83]).toEqual({ date: "2026-12-15", status: "logged", kcal: 1900, glyph: "●" })
      expect(cells[82]).toEqual({ date: "2026-12-14", status: "skipped", kcal: 0, glyph: "–" })
      expect(cells[81].status).toBe("missed")
      expect(cells[81].glyph).toBe("○")
    })
  })

  describe("tdee estimator", () => {
    it("calculates Mifflin-St Jeor RMR and rounded maintenance TDEE", () => {
      expect(
        estimateMifflinStJeorRmr({ weightKg: 80, heightCm: 180, ageYears: 30, sex: "male" }),
      ).toBe(1780)
      expect(
        estimateMifflinStJeorRmr({ weightKg: 65, heightCm: 165, ageYears: 30, sex: "female" }),
      ).toBe(1370)
      const tdee = estimateMaintenanceTdee({
        weightKg: 80,
        heightCm: 180,
        ageYears: 30,
        sex: "male",
        activityLevel: "moderate",
      })
      expect(tdee).not.toBeNull()
      expect(tdee!.roundedTdeeKcal % 50).toBe(0)
      expect(
        estimateMifflinStJeorRmr({ weightKg: 0, heightCm: 180, ageYears: 30, sex: "male" }),
      ).toBeNull()
    })
  })

  describe("backup summary and AI risk tiers", () => {
    it("summarizes valid backup payloads and rejects invalid ones", () => {
      expect(summarizeBackupPayload(null)).toBeNull()
      const summary = summarizeBackupPayload({
        app: "dietinator",
        version: 1,
        exported_at: "2026-12-15T00:00:00.000Z",
        settings: {},
        diary_entries: [{ id: "1" }, { id: "2" }],
        food_cache: [{ yazio_product_id: "a" }],
        deleted_yazio_items: [],
        meals: [],
        meal_items: [],
        water_log: [{ id: "w1" }],
      })
      expect(summary).toEqual({
        exportedAt: "2026-12-15T00:00:00.000Z",
        hasSettings: true,
        diaryEntries: 2,
        foodCache: 1,
        deletedYazioItems: 0,
        meals: 0,
        mealItems: 0,
        waterLogs: 1,
        weightEntries: 0,
        chatMessages: 0,
      })
    })

    it("classifies AI pending action risk tiers", () => {
      const make = (toolName: string) => ({
        call: { id: "c1", name: toolName, arguments_json: "{}" },
        toolName,
        description: toolName,
        args: {},
      })
      expect(classifyPendingRisk([make("log_food")])).toBe("additive")
      expect(classifyPendingRisk([make("set_goals")])).toBe("modify")
      expect(classifyPendingRisk([make("delete_food_entry")])).toBe("destructive")
    })
  })
})

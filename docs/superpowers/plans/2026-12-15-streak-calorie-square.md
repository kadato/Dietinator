# Streak Key and Calorie Square Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the date-bar streak key and the calorie square gauge look right at every value, 0 through over-goal, light and dark, 320px to wide.

**Architecture:** Extract the inline streak into a `StreakKey` presentational component with pure display helpers. Rework `CalorieRing` internals: surfaceAlt track, ink frame, segment gaps via a pure `ringSegments` helper, start notch, fuller center stack. Wire `StreakKey` into the Today date bar where the inline streak lived.

**Tech Stack:** Expo 57, React Native, react-native-svg, Jest with jest-expo and @testing-library/react-native.

**Spec:** `docs/superpowers/specs/2026-12-15-streak-calorie-square-design.md`

## Global Constraints

- Square strict: radius 0, 1.5px ink rules, hard plates only, Departure Mono tabular. No soft shadows, no pills.
- DESIGN.md stays in sync: update the Calorie gauge and Date bar sections with the final behavior.
- No commits. The working tree carries unrelated in-progress edits. Preserve them.
- Local-first paths untouched. No DB, service, or navigation changes.
- Web build screenshots at 320x720 and 390x844, light and dark, are the visual gate. Temporary demo seed variants get reverted from a file backup, never git checkout.

## Review Focus

- Streak 0 on today: muted key present, date bar height and width unchanged from streak 1.
- Streak 1,234 at 320px: number fits inside maxWidth, date label still whole (Today or compact date, never ellipsis).
- Calorie 0% and no goal: frame and track visible, center says 0, NO GOAL SET, no percent line.
- Calorie over goal: danger frame, danger OVER line, Adjust tomorrow line, fill still capped at the perimeter.
- Single-macro day and tiny fat share: no negative or invisible segment lengths, gaps only between visible segments.

---

### Task 1: StreakKey component

**Files:**

- Create: `src/components/StreakKey.tsx`
- Test: `src/components/__tests__/StreakKey.test.tsx`
- Modify: `app/(tabs)/index.tsx` (replace the inline streak branch of `todayOrStreak` with `StreakKey`; today always renders it, including 0)

**Interfaces:**

- Produces: `streakDisplay(streak: number, compact?: boolean): { text: string; unit: "DAY" | "DAYS"; fontSize: number }`
- Produces: `StreakKey({ streak, compact, narrow }: { streak: number; compact?: boolean; narrow?: boolean })`

- [ ] Write failing tests for `streakDisplay`: 0 and 1 and 35 and 365 and 1234 text and unit, font size non-increasing as text length grows, floored at 11.
- [ ] Run `pnpm test src/components/__tests__/StreakKey.test.tsx`, confirm failure (module missing).
- [ ] Implement `StreakKey.tsx`. RN View and Text with `useThemedStyles`, matching `CalorieRing` patterns. Flame from `@expo/vector-icons` MaterialCommunityIcons inside a bordered well. Zero state: surfaceAlt fill, textMuted ink. Positive: warning fill, onWarning ink. minWidth 72, maxWidth 104, height 52, unit hidden when narrow.
- [ ] Add a render test: a11y label at 0 ("0 days logging streak") and at 35. Mock `@/hooks/useTheme` only.
- [ ] Run the test file, confirm pass.

### Task 2: CalorieRing square rework

**Files:**

- Modify: `src/components/CalorieRing.tsx`
- Test: `src/components/__tests__/CalorieRing.test.tsx` (extend)

**Interfaces:**

- Produces: `ringSegments(fillTotal: number, proteinPct: number, carbsPct: number, hasMacros: boolean, colors: { protein: string; carbs: string; fat: string }): { len: number; color: string; offset: number }[]`
- `len` is the rendered length (raw length minus the 3px gap, except the last segment). `offset` is the raw cumulative start, so gaps land on the track.

- [ ] Write failing tests for `ringSegments`: zero fill gives `[]`, three macros give two gaps (rendered total equals fillTotal minus 6), offsets include gap space, tiny segment drops, no-macro single segment has no gap.
- [ ] Run `pnpm test src/components/__tests__/CalorieRing.test.tsx`, confirm the new cases fail.
- [ ] Implement: track stroke `colors.surfaceAlt`, outer frame rect (1.5px, danger when over), start notch rect at top-left, segments from `ringSegments`. Center stack: EATEN label, consumed number, LEFT or OVER line, then OF goal (percent) or Adjust tomorrow. Remove the now-unused `chipTint` import.
- [ ] Run the test file, confirm pass.

### Task 3: Wire-up, docs, gates, screenshots

**Files:**

- Modify: `DESIGN.md` (Calorie gauge and Date bar sections)

**Interfaces:**

- Consumes: `StreakKey` from Task 1, `ringSegments` behavior from Task 2.

- [ ] Run `pnpm exec tsc --noEmit`, `pnpm test`, lint and format check on touched files.
- [ ] Update DESIGN.md gauge and date bar text to match shipped behavior.
- [ ] Build web (`pnpm run build:web`), serve (`pnpm run serve:web`), screenshot Today at 320 and 390 in light and dark via Playwright. Review for clipped text, overflow, cramped spacing.
- [ ] Temporary demo variant (backup first, restore after): 365-day streak plus low goal for over-goal, screenshot both. Confirm the date label stays whole at 320.
- [ ] Empty-day check: navigate to a day before the demo range, screenshot the 0% square.
- [ ] Re-run typecheck and unit tests after the restore. Report results.

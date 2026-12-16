# Streak key and calorie square refinement

## Intent

Both elements fail at the edges of their value range. The streak key vanishes at 0, then grows unbounded and squeezes the date at 100+. The calorie square's pale track disappears on the card, so partial and empty states do not read as a square, and over-goal looks the same as at-goal.

## Goals

- Streak reads correctly at 0, 1, 9, 35, 365, and 1,234+ on 320px and wide screens, without moving the date bar layout.
- Calorie square reads as a square at 0%, partial, 100%, and over goal, in light and dark.
- Keep the square gauge, the warning streak key, swipe navigation, and all accessibility labels. DESIGN.md already pins both shapes.

## Design

### Streak

- New `StreakKey` component in `src/components/StreakKey.tsx`, pure helpers exported for tests.
- Today always shows the key. 0 renders muted on surfaceAlt. Above 0 it renders the warning fill.
- Fixed slot: minWidth 72, maxWidth 104, height 52, flexShrink 0. The date keeps flex 1 and absorbs the rest.
- Flame sits in a bordered well. Number is tabular, thousands separated, font size steps down as the text grows (17 down to a floor of 11). The count alone carries the key; the full phrase lives in the accessibility label. On narrow phones the well shrinks, then drops at three or more characters.
- Accessibility label keeps the full phrase on every state.

### Calorie square

- Track stroke becomes surfaceAlt (as DESIGN.md already specifies) instead of the 18% primary tint.
- A 1.5px ink frame rect sits at the SVG edge, so the square exists at 0%. Over goal, the frame turns danger.
- Macro segments get a 3px track gap between them. Segments too small to show past the gap drop out.
- A filled notch at the top-left corner marks the start of the perimeter.
- Center keeps only the count and the LEFT or OVER line (Adjust tomorrow when over). The card header already carries consumed and goal, so the center never repeats them.
- The consumed number keeps the fit-by-length formula, so 0 and 12,345 both fit the inner square.

## Non-goals

- No layout moves. The streak stays in the date bar, the gauge stays in the summary card.
- No animation, no new tokens, no milestone tiers.

## Verification

Unit tests for the streak display steps and the segment gap math. Typecheck, lint, format check on touched files. Web build screenshots in light and dark at 320 and 390 widths, including temporary demo seeds for 365 days, over goal, and an empty day. Demo seed changes get reverted from backup, never git checkout, because the working tree carries unrelated edits.

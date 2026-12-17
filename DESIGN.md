<!-- provenance: seed b9619c3c pinned brief terminal sharp square beats roll, per app/+html.tsx contract, capture 390x844@2 at localhost:9089 -->

---

name: Dietinator
description: Field terminal for solo nutrition - sharp, square, mono, one-thumb ledger - provenance seed b9619c3c pinned brief beats roll
colors:
primary: "#2a5fc9"
primary-dark: "#7aa2f7"
primary-strong: "#1e4ba3"
primary-strong-dark: "#7dcfff"
primary-muted: "#5a638c"
primary-muted-dark: "#bb9af7"
volt: "#ba5600"
volt-dark: "#ff9e64"
background: "#d5d6db"
background-dark: "#1a1b26"
surface: "#f3f4f9"
surface-dark: "#24283b"
surface-alt: "#e2e4ee"
surface-alt-dark: "#2d324a"
text: "#343b58"
text-dark: "#c0caf5"
text-muted: "#444a6b"
text-muted-dark: "#8c9cc4"
text-on-background: "#343b58"
text-on-background-dark: "#c0caf5"
border: "#343b58"
border-dark: "#7a84b8"
breakfast: "#34548a"
breakfast-dark: "#85a9f8"
lunch: "#784f12"
lunch-dark: "#e0af68"
dinner: "#8c4351"
dinner-dark: "#f8859a"
snack: "#33635c"
snack-dark: "#9ece6a"
water: "#00506b"
water-dark: "#7dcfff"
weight: "#5a1e9e"
weight-dark: "#c0a2f8"
success: "#2f5a16"
success-dark: "#9ece6a"
danger: "#8a1a2e"
danger-dark: "#f8859a"
warning: "#8a5a00"
warning-dark: "#e0af68"
ink-grid: "rgba(15,23,42,0.035)"
ink-grid-dark: "rgba(192,202,245,0.035)"
typography:
display:
fontFamily: "'Departure Mono', monospace"
fontSize: "clamp(1.75rem, 5vw, 2rem)"
fontWeight: 800
lineHeight: 1
letterSpacing: "0"
headline:
fontFamily: "'Departure Mono', monospace"
fontSize: "16px"
fontWeight: 700
lineHeight: 1.2
letterSpacing: "0"
title:
fontFamily: "'Departure Mono', monospace"
fontSize: "14px"
fontWeight: 700
lineHeight: 1.3
letterSpacing: "0.04em"
body:
fontFamily: "'Departure Mono', monospace"
fontSize: "14px"
fontWeight: 400
lineHeight: 1.5
letterSpacing: "0"
label:
fontFamily: "'Departure Mono', monospace"
fontSize: "11px"
fontWeight: 700
lineHeight: 1.2
letterSpacing: "0.08em"
mono:
fontFamily: "'Departure Mono', monospace"
fontSize: "12px"
fontWeight: 700
lineHeight: 1.4
letterSpacing: "0"
rounded:
none: "0px"
xs: "0px"
sm: "0px"
md: "0px"
lg: "0px"
xl: "0px"
full: "0px"
spacing:
xs: "4px"
sm: "8px"
md: "12px"
lg: "16px"
xl: "24px"
2xl: "32px"
components:
button-primary:
backgroundColor: "{colors.primary}"
textColor: "{colors.surface}"
rounded: "{rounded.none}"
padding: "12px 16px"
button-primary-hover:
backgroundColor: "{colors.primary-strong}"
textColor: "{colors.surface}"
rounded: "{rounded.none}"
button-ghost:
backgroundColor: "{colors.surface}"
textColor: "{colors.text}"
rounded: "{rounded.none}"
padding: "12px 16px"
card:
backgroundColor: "{colors.surface}"
textColor: "{colors.text}"
rounded: "{rounded.none}"
padding: "12px"
input:
backgroundColor: "{colors.surface}"
textColor: "{colors.text}"
rounded: "{rounded.none}"
padding: "10px 12px"
tab-active:
backgroundColor: "{colors.primary}"
textColor: "{colors.surface}"
rounded: "{rounded.none}"
padding: "8px 6px"
---

# Dietinator design system

## Overview

**Goal: the field terminal.**

Dietinator works like a handheld field computer for your own body. It uses no soft paper, no pill buttons, and no soft shadows. Every surface is a sheet of graph paper. Light mode rules the sheet at 24px. Dark mode dots the void at 24px. A 1.5px ink rule edges each sheet. Radius stays at zero. The ledger reads like an instrument. Mono columns never jitter. Square keys fill the thumb arc. A single data accent appears only where the body count changes. The UI stays clean and fast with low header weight, so the diary stays legible between bites and with one hand on a crowded train.

The default themes are the Tokyo Night pair: Tokyo Night Light `#d5d6db` paper with `#343b58` ink by day, Tokyo Night `#1a1b26` with `#c0caf5` ink by night. Meal and macro hues are the Tokyo Night syntax hues in each mode. Physicality comes from Physiquinator plates: main cards sit on one hard 3px offset sheet, and the FAB collapses onto its plate when pressed. The volt plate (`#ba5600` light, `#ff9e64` dark) is reserved for the one primary action on a screen.

This system keeps product truth, content, function, and constraints. It drops the prior soft ledger. Task, state, and familiar controls outrank expression. The first viewport proves the mechanism immediately.

**Key characteristics:**

- Square strict. Every card, button, input, bar, and tab uses `0` radius with a 1.5px ink rule. Tinted chips use 1px interior rules, not glows.
- Mono ledger. Departure Mono runs everywhere. Tabular numbers stay forced. Headings use uppercase at 0.04 to 0.08 tracking.
- Paper grid system. Light mode draws a 24px graph on `#d5d6db`. Dark mode draws a 24px dotted void on `#1a1b26` at `0.035` alpha. The system uses no gradients and no blur.
- Tokyo Night ledger. Light paper is `#d5d6db` with wells `#e2e4ee`, ink `#343b58`, and primary `#2a5fc9`. Meals use the Tokyo Night hues deepened for light: `34548a 784f12 8c4351 33635c` with water `00506b`, weight `5a1e9e`, and success `2f5a16`. Hue text holds 4.5 to 1 on its own tint over the card surface in both themes, pinned by `src/theme/__tests__/contrast.test.ts`.
- Thumb-first density. Tight 4 to 12 rhythm. Generous separation sits between groups. The bottom dock holds 52 square keys for one-hand logging.
- Plate authority. No soft shadows anywhere. Cards sit on hard offset plates; border weight and invert carry hierarchy inside them.

## Colors

Full palette. Neutrals carry the page. Each meal and macro owns a card and bar. Water and weight own hydration. Streak amber owns consistency. Primary stays the action color.

### Primary

- **Ink.** The main fill uses #2a5fc9 on light and #7aa2f7 on dark (Tokyo Night pair). Square primary buttons, active tab invert, and ledger rules use the fill. Light mode uses white `onPrimary`. Dark mode uses `#1a1b26` on `#7aa2f7`.
- **Ink strong.** The fill uses #1e4ba3 on light and #7dcfff on dark. The strong fill carries hover and pressed depth.
- **Volt plate.** The fill uses #ba5600 on light and #ff9e64 on dark, with white and `#15161e` text. One volt plate per screen: the Log food FAB and the back-to-today key. Presets without a volt fall back to their warning hue via `voltOf()`.

### Secondary

- **Paper grid.** The ground uses #d5d6db on light and #1a1b26 on dark at `0.035` alpha `--bg-grid`. Light mode adds wells `#e2e4ee`. The ground shows the 24px graph. The graph is the ledger ruling, not decoration.

### Tertiary

- **Terminal data.** Light mode uses grayscale luminance steps. Dark mode keeps phosphor teal #0e8c7a with amber and magenta for macro clarity on the void. Both modes use 1px interior rules. Hue measures, it never fights the mono ledger.

### Neutral

- **Surface.** The fill uses #f3f4f9 on light and #24283b on dark. Sheets, cards, and modals use the fill. Each sheet carries a 1.5px `#343b58` rule on light and `#7a84b8` on dark.
- **Surface alt.** The fill uses #e2e4ee on light and #2d324a on dark. Wells, tracks, and chip grounds use the fill. Bar track background uses the same fill.
- **Ink.** Text uses #343b58 on light and #c0caf5 on dark. Body and numerals use the ink.
- **Ink muted.** Text uses #444a6b on light and #8c9cc4 on dark. Secondary labels and helper use the muted ink.
- **Ink on background.** Text uses #343b58 on light and #c0caf5 on dark. Section titles on the grid ground use the ink.
- **Line.** Lines use #343b58 on light and #7a84b8 on dark, both clearing 3:1 against their grounds. Every card edge is 1.5px. Hairline stays only for inner chip rules at 1px.
- **Alert.** Danger uses #8a1a2e on light and #f8859a on dark and stays square. Warning uses #8a5a00 on light and #e0af68 on dark and stays square. Progress over budget flips to danger ink with 12 percent tint. Alerts never glow.

### Named rules

**The ink rule.** If a surface needs emphasis, give the surface a heavier rule or an invert, never a shadow, glow, or tint scatter. Ink carries the hierarchy.
**The no pill rule.** Use no pill, no capsule, and no rounded tag. Every control is a square sheet with a square label.

## Typography

**Display font.** Departure Mono, a single-weight pixel monospace, runs everywhere. Uncovered glyphs fall back to the system monospace.
**Body font.** Departure Mono.
**Label and mono font.** Departure Mono, tabular numbers, -0.01em.

**Shipping contract.** The face is bundled, not fetched. `DepartureMono-Regular.otf` lives in `assets/fonts` at 82KB. Departure Mono ships one Regular outline, so web maps every requested weight from 400 to 800 to that one file through `src/utils/web-fonts.ts` with the CSS Font Loading API. The mapping keeps the browser from synthesizing faux bold over pixel glyphs. Android resolves the family from `android/app/src/main/assets/fonts`. No other face ships. Glyphs Departure Mono does not cover fall through the stack to the system monospace. No remote font requests run at runtime. Preload is declared in `app/+html.tsx` as `as="font"` with `type="font/otf"` and `crossorigin="anonymous"`, so the first paint never double-fetches.

**Pixel perfection.** For pixel-perfect results, set the font size to increments of 11px. Departure Mono is drawn on an 11px grid. Sizes that are multiples of 11 keep stems on device pixels and avoid half-pixel antialias smear. The scale below snaps every size to the grid with 11, 22, 33 and halves at 11 and 22 steps. Body 14 trades grid purity for readability, but tabular numerals and headings stay on the 11px grid wherever they carry measurement. On web the face forces `font-variant-numeric: tabular-nums` and `letter-spacing: 0` at the grid, with `text-rendering: optimizeLegibility` and no negative tracking.

**Character.** Terminal tool, not decorative mono costume. Every numeral is tabular, so columns hold when `1840` becomes `2012`. Headings are uppercase, tight, and crowded. Body is small and breathable at 14 and 1.5. The mono texture carries the ledger without needing color.

**Chat body exception.** Assistant messages render `Markdown` at `bodySize lg` with 16 and 24 through the shared `src/components/ai-chat.tsx` bubbles. Thin pixel strokes read faint at 14, so chat is the one surface allowed bigger body copy. The tab and the modal share the bubbles and the composer from that module. A second copy is how the modal drifted gray, so put new chat UI there.

### Hierarchy

- **Display.** Display uses 800, clamp 28 to 32, 1.0, 0. Use display for app name on login and empty terminal prompts only. Display stays uppercase.
- **Headline.** Headline uses 700, 16, 1.2, 0. Use headline for section headers `MEALS` and `TODAY` with `MON` in uppercase tracking 0.04.
- **Title.** Title uses 700, 14, 1.3, 0.04. Use title for meal labels `Breakfast`, `Lunch`, `Dinner` and `Snacks`, card titles, and dock keys.
- **Body.** Body uses 400, 14, 1.5, 0. Use body for forms, row names, and helper copy. Measure 65 to 75ch because containers cap at 720.
- **Label.** Label uses 700, 11, 0.08, uppercase. Use label for chips, badges, chart ticks, and tab labels at 10 to 11, always uppercase with wide tracking.
- **Mono.** Mono uses 700, 12, 1.4, 0. Use mono for every changing number. Ring 28, row kcal 16, bar 14, stepper 19.

### Named rules

**The tabular numbers rule.** Any numeral that updates is mono tabular. Body text never carries the remaining budget. The ring 22 or 28 mapped to 22 on grid, row 16, and bar 14 all use mono with `font-variant-numeric: tabular-nums`.
**The 11px grid rule.** For pixel-perfect results, set the font size to increments of 11px. Never use 13, 15, or 17 for tabular data. Use 11, 22, 33 and step weight to show hierarchy. The grid keeps Departure Mono crisp at 11 and layers 700 weight for emphasis instead of half-pixel size.
**The label size rule.** Sizes under 13px are for labels only, meaning short uppercase words, chips, ticks and tabular data. Prose, helper text and banner sentences use 13px or more. Uppercase transforms apply to labels of about three words at most. Longer text keeps sentence case.

## Layout

Graph-paper grid, thumb-first. `breakpointMedium` is 600. `breakpointWide` is 900. `breakpointLarge` is 1280. `breakpointXl` is 1440. `maxWidthContent` is 720. `maxWidthWide` is 1200. `maxWidthXl` is 1200. `maxWidthNarrow` is 420. `sideTabWidth` is 96, drawn at 84. `tabBarHeight` is 56 plus safe area on phones, 48 compact. Spacing scale is tight. `xs` is 4, `sm` is 8, `md` is 12, `lg` is 16, `xl` is 24, and `2xl` is 32. Space is tight inside groups and generous between groups. More space sits above a heading than below the heading.

`PageContainer` centers the page at `maxWidthContent` on phones and `maxWidthWide` at 900. Every tab page shares one wide content width (`maxWidthWide` / `maxWidthXl` 1200) inside a 1364 shell (rail 96 + gap 20 + padding 48 + content 1200), so Today, Stats, Settings, and AI align to the same centered column at any width. The container uses `p-4` at base, `px-6` on wide, and `px-8` on large. On narrow, the Today scroll reserves `pb-32` to clear the FAB above the separated nav keys. At 900 the Today view splits into a fixed summary column (400px, 440px at 1280, 480px at 1440). The two columns scroll independently in a flex row that fills the container height, with the date chrome pinned above the left scroll area, so nothing clips below the fold at short window heights; the calorie square scales down with window height on wide screens (132px floor) so the summary column fits short windows and a flex meal column with a 20px gap (24px at 1280). Meals grid with auto-fit columns at 300px minimum (320px at large), so two meal cards share a row as soon as the column allows. On wide screens the Log food and Shortcuts keys live in the left rail below the tab keys (see Navigation), so the two diary columns fill the shell height and no action floats over or below a meal card; the rail keys navigate to Today with a `todayAction` param and Today opens the matching sheet, then clears the param. Phones keep the absolute FAB above the separated nav keys with the `pb-32` reserve. No scrollbar renders on web at any pointer type and no gutter is reserved (`global.css` hides them). Topology stays the same as before, but sheets are square and ruled.

**Modern big screen.** Tailwind screens map to the same breakpoints with `sm` 600, `md` 900, `lg` 1280, and `xl` 1536. At 900 the stats view uses a 2-column grid. Consistency and Week over week span full width, with the four comparison tiles in a single row on wide. Weight, calories, macros, and water tile 2 by 2, using auto-fit minmax(440px, 1fr) at large (two across at the shared 1200 cap). Settings uses the same shared wide width as every tab page, so form steppers stay readable instead of stretching across the container. The drilldown on wide shows a horizontal tab row for quick switching without losing context. Login on large shows a 72 icon and the 440 form.

One-hand dock. On phones a fixed row sits above the tab bar at `insets.bottom` plus 64 plus 10. The row uses left and right 12, flex row gap 8, and four squares flex 1 min 56 tall for Breakfast, Lunch, Dinner, and Snack with each 52 square. It adds a 56 square primary water quick add at the end. Hit targets are 48 minimum. Thumb arc stays centered. Labels use the full meal name and stay on one line.

**The gutter consistency rule.** Settings defines the gutter with `12px` `spacing.md` on `PageContainer` `default` `720`. Every main surface mirrors that `12px` inset. `add-food`, `log-meal`, `manual-entry`, `meal-builder`, `scan`, and `stats` all use `p-3` and `12px`, never `narrow` `420` waste on `500px` tablets. Today is the one exception that spends the entire space. `PageContainer` `default` `720` with `p-2` `8px` on small phones lets meal cards stretch `366` to `374` and read larger. Wide keeps `px-6`. No page may reintroduce a centered `420` column on medium.

**The grid breathing rule.** Nothing edge-pins. Even the void respects the 24px ruling. Wide is two columns, not a wider single column.

## Elevation and depth

Cards sit on hard plates. Rule weight and invert carry hierarchy inside the card; the plate carries the card on the paper.

Sheets at rest are paper or surface with a 1.5px ink rule and no blur, offset onto a solid plate sheet in the border ink. Pressed sheets invert or fill with `surfaceAlt`. The FAB slides 3px onto its plate when pressed (`plates.md` in `src/theme/tokens.ts`, rendered by `src/components/Plate.tsx`) instead of scaling.

### Shadow vocabulary

- **No soft shadows.** Every `shadow-soft` token is overridden to `none`. Blur is a regression.
- **Hard plate.** One solid sheet offset exactly 3px behind a card or key in the border ink (`plates` in `src/theme/tokens.ts`, `src/components/Plate.tsx`). Main diary cards, meal sections, food rows, stat cards, settings sections, dialogs, and the toast sit on plates. Standalone keys on the paper (date keys, nav keys, log-meal tabs, bottom cluster keys, FAB) each sit on their own plate. The plate renders two ways only: `<Plate>` for static surfaces, and `plateShadow()` in `src/theme/helpers.ts` where a style must carry the shadow itself (pressed keys, style-driven shells). No other box-shadow literals.
- **Focal wells, commit keys, steppers, and fields.** Small controls inside a plated card (chips, pills, data-row icons) stay flat and bordered. Four kinds of inner control carry their own plate so they do not read flat: the icon well beside a title or subtitle (page, modal, and section headers, via `IconWell` and `ScreenHeader` in `src/components/`), the one primary commit key per footer or row (SAVE buttons, the log key on a meal row, modal primary actions), the plus and minus keys and center field of `NumberStepper`, and text inputs (the gluestack `Input` primitive plates itself; standalone fields use `plateShadow()`). Never plate a card inside a plated card.
- **Popover.** Former `0 6 20 rgba` is removed and replaced with square 1.5px rule and no blur.

### Named rules

**The plate rule.** Soft shadow is a regression; a hard offset sheet is the system. One plate level deep for cards: never plate a card inside a plated card. Focal title wells and primary commit keys are the only plated elements allowed inside a card.

## Shapes

Sharp and square. All radii are `0`. Cards, buttons, inputs, tabs, pills, bars, avatars, and icon wells are rectangles with 1 to 1.5px rules. Where a radius would soften, the system uses a rule or an invert instead. Pills are squares with 1px interior rules at 12 to 22 percent tint, not capsules. Bars are rectangles with 1px track border and square fill. Avatar wells are 38 squares with 1px rule, not 12 radius. The outer ledger `3xl 24` and `2xl 16` are now `0`.

## Components

### Buttons

- **Shape.** Shape is square `0` with `1.5px` rule. Padding is `12 16` at md and `10 12` at sm. Radius stays `0`.
- **Primary.** Ink fill is `#2a5fc9` on light with white mono label, and `#7aa2f7` on dark with `#1a1b26` label. Hover and pressed depth use the strong fill `#1e4ba3` on light and `#7dcfff` on dark. The FAB uses the volt plate instead.
- **Ghost.** Ghost uses surface fill with `1.5px` ink rule and ink label.
- **Icon.** Icons use Ionicons at 18 to 22 with square stroke, not round.

### Chips

- **Style.** Style is square sheets with `1px` rule at `color 45` percent and ground at `color 22` percent. Padding is `6 10` at xs to `11 5.5` at md with mono 12 to 14 tabular.
- **State.** State is static. Selected chips invert. Selected chips use ink fill with paper label.

### Cards and containers

- **Corner style.** Corners are `0` everywhere.
- **Background.** Background is `surface` sheet with `1.5px` ink rule on the 3px hard plate.
- **Internal padding.** Padding is `12` tight and `16` comfortable. Ledger header band uses `surfaceAlt` with 1.5px below rule.
- **Nesting.** Sections nest one card level. Inside a card, use divider rules and flat rows, not bordered boxes inside bordered boxes.

### Inputs and fields

- **Style.** Style is surface sheet with `1.5px` ink rule, `0` radius, `10 12` padding, and mono 14.
- **Focus.** Focus is `1.5px` solid ink square outline at `1px` offset with no glow and no inset ring.
- **Disabled.** Disabled uses `0.5` opacity, not muted color.

### Navigation

Left rail mirrors the mobile dock rotated vertical: separated keys on the paper over transparent ground, 8px gaps, each key 84 wide and 56 tall on its own hard plate with a 1.5px ink rule, a 20px icon in a 24 well over an 11px uppercase label. The brand stamp is a full-width primary key at the top. Inactive keys use the surface fill with muted ink, hovered keys take `surfaceAlt` with their destination hue rule, the focused key fills with its hue, and pressed keys slide onto their plates. Below the tabs, after a wider gap, sits the Log food volt key at 56 tall (plus icon, one volt plate), then the Shortcuts key at 48 tall on web only (help-circle icon, quiet surface fill). Both are buttons, not tabs: they navigate to Today with a `todayAction` param and Today opens the log or shortcuts sheet. The GitHub link follows as a quieter 48px key after a wider gap, with no divider rule. Mobile navigation is four separated keys floating on the paper: 12px insets on the sides and bottom plus safe area, 8px gaps, each key 56px tall with its own `1.5px` border and 4px plate. The active key fills with its tab hue (Today primary, AI weight violet, Stats success green, Settings warning); inactive keys use the surface fill. Labels stay visible at every width, 11px mono uppercase. Brand mark is 44 square with `1.5px` rule and `12` percent tint.

### Calorie gauge

Square perimeter gauge, not a circle. Size runs 176 to 208 by viewport. The `surfaceAlt` track sits inside a 1.5px ink frame, so the square reads at 0%. Macro segments run clockwise from the top-left corner at 10 stroke scaled by size, with sharp mitred corners and no gap between segments. A filled notch marks the start corner only when the gauge has fill. Over goal, the frame and notch turn danger. Center stacks only the eaten count in mono extra bold tabular fit by text length (one or two digits get a taller cap plus a KCAL unit, so a lone slashed 0 reads as a number) over a LEFT or OVER line, then Adjust tomorrow when over. The card header band already carries consumed and goal, so the center never repeats them. The gauge and the container share the same square.

### Loading spinner

Square well with a full `surfaceAlt` track. One single edge carries the ink and sweeps around the perimeter. The spinner uses no multi-side arc and no circle.

### Tab dock for phones

Four separated keys, 56 tall, 8px gaps, detached 12px from the sides and bottom (plus safe area), each on its own 3px plate. Icons are 20 in a 24 well. Labels always show at 11px uppercase 0.1 tracking. The active key fills with its own hue; inactive keys use the surface fill with `textMuted` content.

### Date bar

Separated keys at every width, 52 tall, 8px gaps, each key with its own border and 3px plate: previous day (44), date (flex, solid primary ground), next day (44), then the streak key or the volt back-to-today key, then refresh (dropped below 380px, where pull-to-refresh covers it) and copy. Never a merged strip: shared rules make cells crowd and merge their shadows. The compact date label (`Today`, `12/14`) keeps the text whole on narrow phones. The streak key (`src/components/StreakKey.tsx`) always renders on today: muted on `surfaceAlt` at 0, warning fill above 0, so the bar never jumps. Its slot is capped at 72 to 104 wide with `flexShrink` 0, the count steps down in size as digits grow (floor 11, thousands separated), and the count alone carries the key; the full phrase lives in the accessibility label. The date label absorbs the rest and never truncates while the streak fits its cap.

### Demo banner

On phones the demo strip runs edge to edge with icon and copy at the left and Reset plus Exit at the right. On wide screens it becomes a contained strip on its own hard plate, capped at the diary content width and aligned with the columns below, with icon, copy, and both keys packed to the left edge of a bordered surface sheet. Reset carries a primary tint fill with primary text, never the volt plate; Exit sits on the surface fill.

### Stat cards

The summary header, water, weight, and stats comparison tiles use the stat-card pattern: a value band in the accent tint closed by a 3px accent rule, over a `surfaceAlt` label strip. Water adds a thin progress track in its band; weight keeps its spark bars there.

### Meal section header

Square sheet with `1.5px` rule. Avatar is 38 square with `1px` rule. Label uses 13 mono uppercase `0.04` tracking. Kcal uses 15 mono. Goal line uses 10 mono. Pills stay square. Add button is 36 square with `1px` rule and primary invert.

Expanded rows for `DiaryEntryRow` use `38` icon, `13` name, `14` kcal, and `32` actions and keep the clip fix. `macroRow` uses `flexWrap wrap` with `columnGap 4` and `rowGap 4`. `info` uses `overflow hidden`. `kcalBlock` uses `flexShrink 0`. `pillContainer` uses `wrap` with `rowGap 4`. `pillXs` uses `6 by 2` and `11 by 14`. Bigger metrics wrap to a second line instead of clipping into `kcal` or `actions`.

### Modal dismissal

Every modal dismisses on backdrop tap and `Escape`. `ModalContainer` wide renders an absolute `Pressable` backdrop behind the centered dialog and calls `useSafeBack` with `useEscapeToClose`. `MealSlotModal` with the `+` FAB sheet and `CreateOptionsModal` with the three-dot sheet both use a dim `rgba` `View` centered with an absolute backdrop `Pressable` and `useEscapeToClose`. The sheet `Cancel` is a boxed button with `1.5px` `border`, `surfaceAlt`, `px-6 py-2.5`, and mono uppercase.

### Modal header

Every functional dialog takes `ModalHeader` in `src/components/ModalHeader.tsx`. The header shows a 4px accent bar on the top edge, then a tinted band closed by a 3px accent rule, with a solid accent icon well on its own hard plate, an accent title, and a muted subtitle that may wrap to two lines. Page headers take the same shape on the paper through `ScreenHeader`: a plated solid well, a 22px uppercase title, and a muted subtitle. Water uses water cyan. Weight uses weight violet. Create and pickers use primary or the target meal color. The date pickers keep their month row under the same bar and button sizes. Primary modal actions (Log, Copy, Today) use the volt plate at 52px; secondary keys are bordered surface keys at the same height. Dialog sheets sit on the 3px plate. Controls inside a sheet stay flat and bordered.

### Log meal FAB cluster

Search sits next to scan on the right. `FabCluster` puts search and scan on the right and back on the left. Never use center gap across the screen. Quick-add and meal log refresh only the logged section. The list shows no `FlatList` flash. Collapsed preview caps at `3` with `+N more`.

### Bottom one-hand dock

Four flex squares at 56 tall use `1.5px` ink rule and surface fill. Icons are 18 mono black. Labels use the full meal name in mono uppercase 0.06 tracking. The row adds a primary water square 56 with ink invert. Gap is 8 with thumb arc centered and pointerEvents box-none.

### Segmented control

Square well with `1px` ink rule and `surfaceAlt` ground. Options flex 1 square. Active option uses ink fill with paper label.

### Number stepper

Square minus and plus at 36 or 48 use `1.5px` ink rule and surface fill. Central input is square 68 to 120 with `1.5px` rule and 19 mono bold centered. Long-press repeats at 90ms.

## Do and do not

### Do

- Keep every sheet square with a 1.5px ink rule. The grid and the rule carry the depth.
- Give controls that sit side by side the same box height. Stepper keys equal input. Quick-add wells equal quick-add buttons. Footer pairs stay equal. Mixed heights inside one row read as breakage.
- Keep numbers mono tabular at `28 16 13`, so the ledger never reflows.
- Use the thumb dock for one-hand logging. Use four meal squares with water quick add, 48 minimum, and labels uppercase wide.
- Center the ledger in `720` with `12 16` rhythm and respect the 24px graph.
- Invert for selection. Ink fill with paper label is the only selected state.

### Do not

- Round anything. Use no `3xl`, no `full`, and no `12` radius.
- Shadow anything soft. Use no `soft-2`, no `0 8 24`, and no blur. Depth is the hard plate, one level deep.
- Tint header weight with teal scatter. Ink is the header weight. Color stays only for data where needed.
- Hide focus. The `1.5px` square outline at `1px` offset is not optional.
- Rely on color for meal identity. Meal name labels carry the ledger, not hue.
- Trap content behind the FAB. The Today scroll reserves `pb-32` on phones so the last meal clears the FAB above the nav keys.

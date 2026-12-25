# Theme system

Modular, deduped styling for Dietinator. One palette, many surfaces, future themes plug in without touching 100 files.

## Layout

```
src/theme/
  palette.ts      - ColorPalette type
  tokens.ts       - spacing, borders, radii, tints, overlays, layout, fonts
  themes.ts       - lightColors, darkColors, ThemeName, themes registry, getColors
  helpers.ts      - chipTint, cardStyle, barTrackStyle, barHighlight, plateShadow
  css.ts          - cssVarsForTheme() for global.css
  index.ts        - barrel: `import { spacing, getColors, cardStyle } from "@/theme"`
```

`src/theme.ts` re-exports this folder so `import from "@/theme"` keeps working.

## Single source of truth

`src/theme/themes.ts` owns every hex. `src/theme/css.ts` turns it into CSS vars. `global.css` mirrors those vars, `tailwind.config.js` meal tokens use `var(--meal-*)`, and `components/ui/gluestack-ui-provider/config.ts` is overridden by `global.css` for borders/primary. Update `themes.ts` and the whole app follows.

Do not hard-code hex elsewhere. Use `useTheme().colors` on native and `var(--app-*)` on web.

## Tokens

- `spacing`: 2xs 2, xs 4, sm 8, md 12, lg 16, xl 24, 2xl 32. Use these, not literals 6/10/12.
- `borders.width` 1.5, `borders.widthThin` 1, `radii.none` 0. Always reference these, not `1.5` or `0` literals.
- `tints.chip`: 0.14.
- `overlays`: backdrop `rgba(0,0,0,0.45)`, highlight `rgba(255,255,255,0.22)`.
- `layout`: breakpoints 600/900/1280/1440 and shell widths.
- `fonts.mono`: Departure Mono everywhere, tabular-nums forced.

## Helpers

Use these instead of inlining 5 props:

- `chipTint(accent, alpha=0.14)` - 14% tinted well for chips, badges, icon wells.
- `cardStyle(colors)` - surface + 1.5px ink rule, flat.
- `barTrackStyle(colors)` + `barHighlight` - progress track/fill.

Before:

```ts
style={{ backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border, borderRadius: 0, boxShadow: "none", elevation: 0 }}
style={{ backgroundColor: `${accent}14` }}
```

After:

```ts
style={cardStyle(colors)}
style={{ backgroundColor: chipTint(accent) }}
```

## Adding a theme

1. Define the palette in `src/theme/presets/vscode.ts` or `src/theme/themes.ts`:

```ts
export const sepiaColors: ColorPalette = {
  background: "#fdf6e3",
  surface: "#eee8d5",
  // ... copy lightColors and recolor ...
}
```

2. Add it to the `themes` registry in `src/theme/themes.ts` so `listThemes()` and `cssVarsForTheme()` pick it up.

3. Add the matching `html.theme-sepia` block in `global.css`:

```css
html.theme-sepia { --app-background: #fdf6e3; ... }
```

4. Verify: `pnpm run typecheck`, check `global.css` and `tailwind.config.js` use vars, not hex.

## Deduplication checklist

- No `borderWidth: 1.5` literal - use `borders.width`.
- No `borderRadius: 0` literal - use `radii.none`.
- No `boxShadow: "none"` + `elevation: 0` pair without `cardStyle` or `barTrackStyle`.
- No `${hex}14` suffix - use `chipTint` or `withAlpha`.
- No duplicated `--app-background` hex - derive via `css.ts`.
- No meal hex outside `themes.ts` - `tailwind.config.js` uses `var(--meal-*)`.

Run `grep -R "borderWidth: 1.5" --include="*.ts" --include="*.tsx" src app` - should be empty.

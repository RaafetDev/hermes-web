# Hermes Web design system

## Source of truth

The web design system is derived from the upstream Compose implementation at commit `e08fedf5532fecc3ffda0dad072de21c646caefb`, not from generic Material defaults.

Primary sources:
- `DESIGN.md`
- `app/src/main/java/com/m57/hermescontrol/theme/Theme.kt`
- `ThemeRegistry.kt`
- `PaletteTemplate.kt`
- `HermesStatusColors.kt`
- `presets/*Scheme.kt`
- `Type.kt`, `Spacing.kt`, `Shapes.kt`, `Motion.kt`
- Shared UI adapters under `ui/common/`

## Visual principles

The upstream design describes a technical, focused, utilitarian and crisp interface. It prioritizes information density, touch clarity and honest feedback. It explicitly warns against decorative noise, arbitrary parallel control implementations and redundant components.

The upstream implementation uses Material 3 Expressive with explicit existing palettes, typography, shape scale and expressive motion. The web implementation must preserve semantic roles and behavior, while documenting unavoidable browser differences.

## Extracted token facts

- Theme registry order: Default, Monochrome, Gruvbox, Catppuccin, AMOLED, Nord, Garnet.
- Theme preference: System, Light, Dark.
- AMOLED is dark-only. If Light is selected, the original resolver falls back to the Default light palette.
- Status colors are brand-defined semantic colors and remain independent of Android Dynamic Color.
- Material `error`, `on-error`, `error-container` and `on-error-container` CSS roles are aliases of the selected palette's Hermes `status.error`, `status.onError`, `status.errorContainer` and `status.onErrorContainer` values, matching `PaletteTemplate.kt`'s derivation. The mapping is covered by `applyTheme.test.ts`.
- Spacing implementation values: xs 2dp, sm 6dp, md 12dp, lg 18dp, xl 24dp, xxl 36dp. The comments contain an older inconsistent scale; the actual declarations are authoritative.
- Shape radii: extra-small 4dp, small 8dp, medium 12dp, large 16dp, extra-large 28dp.
- Typography is fully extracted from Type.kt: 15 Material roles, each with its exact source font size, line height, weight and letter spacing. Android FontFamily.Default maps to the browser's native system UI font stack; code/logs use a monospace stack.
- Motion.kt declares no numeric duration or easing values. HermesControlTheme applies MotionScheme.expressive(); the CSS duration values are explicitly browser-side approximations, not claimed Android token values.
- Palette comparison against all seven Kotlin preset files found no mismatches across the 12 supported preset/mode combinations and 56 mapped semantic roles per palette (43 Material slots plus 13 status roles). AMOLED remains dark-only; its Light-mode fallback is Default Light.

## Typography scale

All dimensions below are copied from upstream Type.kt; CSS uses px as the browser equivalent of the source sp values at the default scale. Weights map Bold=700, SemiBold=600, Medium=500 and Normal=400.

| Role | Size / line height | Weight | Letter spacing |
|---|---:|---:|---:|
| displayLarge | 44 / 52 px | 700 | -0.5 px |
| displayMedium | 36 / 44 px | 700 | -0.25 px |
| displaySmall | 30 / 38 px | 600 | 0 px |
| headlineLarge | 28 / 34 px | 600 | 0 px |
| headlineMedium | 24 / 30 px | 600 | 0 px |
| headlineSmall | 20 / 26 px | 600 | 0.1 px |
| titleLarge | 20 / 26 px | 600 | 0.1 px |
| titleMedium | 16 / 22 px | 500 | 0.15 px |
| titleSmall | 14 / 20 px | 500 | 0.1 px |
| bodyLarge | 16 / 24 px | 400 | 0.25 px |
| bodyMedium | 14 / 20 px | 400 | 0.2 px |
| bodySmall | 12 / 16 px | 400 | 0.4 px |
| labelLarge | 14 / 20 px | 600 | 0.1 px |
| labelMedium | 12 / 16 px | 500 | 0.5 px |
| labelSmall | 11 / 16 px | 500 | 0.5 px |

The source uses FontFamily.Default, not Inter. The web token therefore uses a native system UI stack rather than forcing a downloaded brand font. The monospace role is reserved for terminal/code/log content. All roles are exposed as --md-sys-typescale-* CSS variables and .hermes-type-* utility classes in client/src/styles/tokens.css.
## Web mapping rules

- Define semantic CSS custom properties for Material color roles, status roles, typography, spacing, shape and motion.
- Use CSS logical properties and direction-aware navigation.
- Do not make monochrome/AMOLED status meaning depend on hue; pair status color with text or icon.
- Respect reduced-motion preferences.
- Keep a user-selected theme authoritative over system preference.
- Do not claim that browser colors reproduce Android wallpaper extraction.

The seven source palettes are stored in client/src/themes/palettes.ts; palettes.test.ts checks preset order, semantic role counts, contrast pairs, AMOLED true-black surfaces and fallback behavior. Source-to-web palette values were independently compared against the Kotlin preset assignments at the pinned baseline.

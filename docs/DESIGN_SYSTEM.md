# Hermes Web design system

## Source of truth

The web design system is derived from the upstream Compose implementation at commit `d6ebc909c5fd7f76fe6224970bf4ac0415594e36`, not from generic Material defaults.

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
- Spacing implementation values: xs 2dp, sm 6dp, md 12dp, lg 18dp, xl 24dp, xxl 36dp. The comments contain an older inconsistent scale; the actual declarations are authoritative.
- Shape radii: extra-small 4dp, small 8dp, medium 12dp, large 16dp, extra-large 28dp.
- Typography uses the platform default UI font and a separately defined monospace role for code/logs. Exact full type scale extraction is pending.
- Motion.kt exposes a Motion token holder, while the Compose theme applies Material's expressive motion scheme. Actual component motion behavior is also defined by shared component adapters and screen implementations.

## Web mapping rules

- Define semantic CSS custom properties for Material color roles, status roles, typography, spacing, shape and motion.
- Use CSS logical properties and direction-aware navigation.
- Do not make monochrome/AMOLED status meaning depend on hue; pair status color with text or icon.
- Respect reduced-motion preferences.
- Keep a user-selected theme authoritative over system preference.
- Do not claim that browser colors reproduce Android wallpaper extraction.

Palette slot values and full CSS mapping are still being extracted; this document is not a palette implementation.

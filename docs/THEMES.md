# Theme presets

## Registry

The upstream `ThemeRegistry.kt` registers these seven presets in this order:

1. Default (Slate)
2. Monochrome
3. Gruvbox
4. Catppuccin
5. AMOLED
6. Nord
7. Garnet

Each preset is a `ThemePalette` built from the common `PaletteColors` schema in `PaletteTemplate.kt`. A preset supplies semantic Material roles and semantic Hermes status colors for the supported mode(s).

## Mode behavior

The upstream `ThemeMode` supports `FULL`, `DARK_ONLY` and `LIGHT_ONLY`. Default is a full palette and is the fallback palette. AMOLED uses `buildThemeDarkOnly`; when Light mode is selected, the resolver returns Default Light. Other preset mode support must be confirmed from each preset constructor.

Theme preference is `SYSTEM`, `LIGHT` or `DARK`. Android Dynamic Color is opt-in and available on Android 12+; it changes the Material color scheme but Hermes semantic status colors are still resolved from the selected preset.

## Semantic slots

The source palette model includes primary/on-primary/container roles; secondary and tertiary equivalents; background/on-background; surface/on-surface; surface variant; surface dim/bright; fixed/dim roles; five surface-container tiers; inverse surface roles; outline/outline variant; scrim; and a Hermes status palette.

The web port must map these exact source roles into CSS variables. Do not derive a palette by choosing a seed color or by using Material defaults.

## Preset source files

- `theme/presets/DefaultScheme.kt`
- `theme/presets/MonochromeScheme.kt`
- `theme/presets/GruvboxScheme.kt`
- `theme/presets/CatppuccinScheme.kt`
- `theme/presets/AmoledScheme.kt`
- `theme/presets/NordScheme.kt`
- `theme/presets/GarnetScheme.kt`

The extracted palette data is committed in `client/src/themes/palettes.ts`. Each shipped mode contains 43 Material color slots and 13 Hermes status roles. The `resolvePalette` function reproduces the upstream missing-mode fallback. Contract tests cover the seven presets, role counts, AMOLED true-black surfaces and Default Light fallback. Pixel-level visual comparison, full contrast calculations and interaction verification remain in progress.

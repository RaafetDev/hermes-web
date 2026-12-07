# Original icon parity

## Source of truth

All icon geometry must come from the pinned Android source:

- Repository: `Hy4ri/hermes-mobile`
- Baseline: `d6ebc909c5fd7f76fe6224970bf4ac0415594e36`
- Android Compose BOM: `2026.11.01` (`gradle/libs.versions.toml`)
- Icon dependency: `androidx.compose.material:material-icons-extended`, version resolved through the upstream Compose BOM
- Navigation registry: `app/src/main/java/com/m57/hermescontrol/ScreenRegistry.kt`
- Custom Memory icon: `app/src/main/java/com/m57/hermescontrol/ui/common/NeurologyIcon.kt`
- Launcher icon layers:
  - `app/src/main/res/drawable/ic_launcher_background.xml`
  - `app/src/main/res/drawable/ic_launcher_foreground.xml`
  - `app/src/main/res/drawable/ic_launcher_monochrome.xml`
  - `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`

## Non-negotiable rule

Do not substitute Lucide, Unicode glyphs, emoji, arbitrary SVGs, or visually similar icons for upstream icons. A web icon is accepted only when its vector path and fill/outline variant match the corresponding upstream icon. Mirrored icons must preserve the source's RTL behavior. Size, stroke/fill, optical alignment, tinting, content description, and interaction state must also be mapped.

## Implemented in this change

`client/public/hermes-icon.svg` is a web SVG port of the Android adaptive launcher icon layers. It preserves the source 108×108 viewport, background gradient, foreground path geometry, source colors, and transform. The app shell brand mark and browser favicon use this same asset.

Source values:
- Background gradient: `#252B2D` to `#0F1416`
- Foreground main glyph: `#DEE3E5`
- Wing accent: `#80D5D2`
- Viewport: `108 × 108`

## Navigation icon manifest

The source registry defines these icons. The web port must bundle matching Material Icons Extended vector paths (not merely icons with similar names):

| Screen | Android source icon |
|---|---|
| Chat | `Icons.AutoMirrored.Filled.Chat` |
| History | `Icons.Filled.History` |
| Projects | `Icons.Filled.Workspaces` |
| Profiles | `Icons.Filled.AccountCircle` |
| Bots | `Icons.Filled.SmartToy` |
| Cron jobs | `Icons.Filled.Schedule` |
| Webhooks | `Icons.Filled.Webhook` |
| Kanban | `Icons.Filled.ViewKanban` |
| Skills | `Icons.Filled.Inventory2` |
| Toolsets | `Icons.Filled.Build` |
| Plugins | `Icons.Filled.Extension` |
| Configuration | `Icons.Filled.Code` |
| Connectors | `Icons.Filled.Power` |
| Memory | Custom `NeurologyIcon` vector (exact path ported to `client/src/icons/neurology.ts`; rendered by `client/src/components/HermesNeurologyIcon.vue`; guarded by `client/src/icons/neurology.test.ts`) |
| Models | `Icons.Filled.Psychology` |
| Local models | `Icons.Filled.Memory` |
| Pairing | `Icons.Filled.Devices` |
| Keys | `Icons.Filled.Key` |
| Channels | `Icons.Filled.Sensors` |
| Providers | `Icons.Filled.Cloud` |
| Gateway | `Icons.Filled.Bolt` |
| System | `Icons.Filled.Dns` |
| Logs | `Icons.Filled.HistoryEdu` |
| Analytics | `Icons.Filled.BarChart` |
| Billing | `Icons.Filled.AccountBalanceWallet` |
| Files | `Icons.Filled.Folder` |
| Achievements | `Icons.Filled.EmojiEvents` |
| Settings | `Icons.Filled.Settings` |

The custom Memory icon is now ported byte-for-byte at the path-data level: `client/src/icons/neurology.ts` contains the exact `PATH` string, original 960×960 viewport and +960 Y translation from `NeurologyIcon.kt`; `client/src/components/HermesNeurologyIcon.vue` renders it with `currentColor`. `client/src/icons/neurology.test.ts` guards the coordinate system and path signature.

This manifest is not a claim that the corresponding web screens are implemented. It is the exact source icon inventory to use as those screens are ported.

## Verification required

- The custom Android `NeurologyIcon.kt` path is now ported byte-for-byte into `client/public/icons/neurology.svg` and `client/src/components/icons/NeurologyIcon.vue`, retaining the 960×960 source viewport and the Compose `translateY=960` group transform. The SVG uses `currentColor` in place of the source `IconDefaultFill` so the existing Hermes theme supplies the tint.
- Compare every standard Material icon path against the exact Android Material Icons Extended artifact version.
- Verify filled/outlined/auto-mirrored variants and RTL rendering.
- Verify icon dimensions, baseline alignment, tint roles, disabled/selected states, tooltips, and accessible labels.
- Capture visual regression screenshots at the same logical size and theme as Android.
- Do not mark icon parity VERIFIED until the full screen-level icon inventory has been checked.

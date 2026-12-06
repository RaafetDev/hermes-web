# Source mapping

| Upstream source | Responsibility | Planned web destination | Notes |
|---|---|---|---|
| `ui/**` | Screens, ViewModels and presentation | `client/src/features/**` | Map each screen/view model pair individually |
| `data/model/**` | REST and domain data models | `shared/types/**`, `shared/schemas/**` | Preserve serialization names/nullability |
| `data/remote/HermesApiService.kt` | REST contract | `client/src/services/http/**` | Extract exact methods, annotations and query/body fields |
| `data/remote/ApiClient.kt` | HTTP client construction | `client/src/services/http/**` and optional Node adapter | Browser constraints decide final split |
| `data/remote/ServerEndpoint.kt` | URL parsing and endpoint derivation | `shared/network/**` | Preserve validation and URL semantics |
| `data/remote/ServerTrust.kt`, certificate classes | TLS trust and client certificates | Node security bridge or documented browser limitation | Never silently downgrade TLS |
| `data/ws/**` | Gateway transport, RPC, events and typed contracts | `client/src/services/gateway/**`, `shared/schemas/**` | Keep REST and RPC distinct |
| `data/local/**` | Local persistence/cache/drafts | Browser storage adapters | Review SQLCipher and encryption assumptions |
| `data/tunnel/**` | SSH tunnel support | Optional Node tunnel service | Requires explicit secure design |
| `theme/**` | Theme tokens and presets | `client/src/themes/**` | Exact values extracted from source |
| `notification/**` | Background lifecycle and alerts | Web Push/service worker/server | Browser lifecycle is not Android foreground service |
| `assistant/**` | Voice assistant integration | Browser speech APIs where available | No parity claim without browser test |
| `share/**` | Android share intents | Web Share API and upload UI | Feature detection required |
| `shortcuts/**`, `tile/**` | Launcher shortcuts and Quick Settings | PWA shortcuts where supported; tile blocked | Android-only behavior must be documented |

This is a mapping plan, not proof that any row has been implemented.

# Landing and onboarding port status

**Upstream baseline:** Hermes Mobile 4.5.1, commit `e08fedf5532fecc3ffda0dad072de21c646caefb`.

## Android source behavior

`ui/landing/LandingScreen.kt` provides a centered first-run landing surface with app-language selection, Hermes branding/title/subtitle, a Connections action, and the authentication-login action. When profile lock is active, the screen hides language/connection/login controls and shows the protected-profile explanation and unlock card.

## Web mapping

The web app currently uses the Overview route in `client/src/App.vue` as the landing/onboarding surface:

- Theme preset, system/light/dark mode and LTR/RTL controls.
- Dashboard URL entry and auth-mode discovery.
- Token, password and browser sign-in flows with credential validation.
- Profile-lock setup/unlock surface.
- Saved dashboard connection management in `ConnectionsView.vue`.

## Remaining parity

The web UI currently has English labels with an RTL direction toggle, not the Android app-language menu or complete Arabic localization. The first-run composition, locked landing layout and Material 3 visual parity also remain incomplete. The landing/onboarding feature is therefore PARTIAL, not complete.

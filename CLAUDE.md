# GymHub Studios — engineering guide for Claude Code

GymHub Studios ("GymHub", gymhub.studio) rents private, unstaffed training studios by the hour in Switzerland (Hub 1: Zürich, opening July 2027). The member app is the whole front desk: sign-up, ID verification, booking, payment, door access, support.

**Source of truth for behaviour: the member app spec, a Google Doc in the GymHub Google Drive** ("GymHub Studios — Mobile App Specification"): https://docs.google.com/document/d/1ICCgpoMFSe7ij3SL1W1FdiURtPqAV1N9Zpskp25GJ14/edit
Read it through the Google Drive connector before building a feature, and re-read it at the start of each session because it is still changing. If the connector is unavailable, stop and say so; do not guess the spec. If the spec and this file disagree, ask.

## Current phase

1. **Phase 1 (now): demo app on a mock backend.** Fully working iOS + Android app against an in-memory `MockApi`. Goal: a convincing demo on a real phone for partners and investors.
2. Phase 2: real backend (TypeScript API + Postgres, hosted in CH/EU) and a back office.
3. Phase 3: swap `MockApi` → `HttpApi` and wire the real third-party SDKs.

Do not build backend code in phase 1, but write everything so phases 2–3 need no UI changes.

## Repo layout

pnpm workspaces monorepo:

- `apps/mobile` — Expo app, including `MockApi` and its seed data (phase 1)
- `apps/backend` — TypeScript API + Postgres (later, phase 2)
- `apps/backoffice` — admin back office (later, phase 2)
- `packages/contract` — the API contract: zod schemas (source of truth) → TypeScript types, the section 11 operation table (`operations.ts`, with HTTP method/path per operation) and the generated `openapi.yaml`. Shared by the app, the mock and the future backend. Consumed as TypeScript source (no build step).

Do not create `apps/backend` or `apps/backoffice` until phase 2.

Inside `apps/mobile/src`:

- `app/` — Expo Router routes only (`(tabs)/`, `help`, `dev-menu`)
- `api/` — `index.ts` picks the `GymHubApi` (`EXPO_PUBLIC_API=mock|http`); `mock/` = `MockBackend` (rules a real backend would own; UI must never import `mock/rules.ts`), `MockApi` (latency, errors, contract validation), `seed/*.json`; `http/HttpApi.ts` is generated from the operation table
- `config/` — config module (`useConfig()`; cache + built-in defaults; maintenance/forced-update gate)
- `i18n/` — `locales/de-CH.json`, `locales/en.json`, `format.ts` (money, dates, times in the hub timezone)
- `services/` — `clock` (use `clock.now()` / `useNow()`, never `Date.now()` for business logic), `session`, `vendors/` (provider interfaces + mocks)
- `dev/` — dev settings store, dev menu controls, DEV button

## Commands

- `pnpm --filter mobile start` — run on a phone (Expo Go)
- `pnpm typecheck` / `pnpm lint` / `pnpm test` — all workspaces
- `pnpm contract:openapi` — regenerate `packages/contract/openapi.yaml` after changing the contract
- Add Expo modules with `pnpm expo install <pkg>` (inside `apps/mobile`) so versions match the SDK. Expo changes between SDKs: check the versioned docs (`https://docs.expo.dev/versions/v<major>.0.0/`) rather than memory.
- pnpm blocks dependency build scripts; allow them explicitly under `allowBuilds` in `pnpm-workspace.yaml`.

## Stack (decided)

- React Native + Expo (SDK 58), TypeScript strict, Expo Router, EAS Build
- TanStack Query for server state; Zustand for the few client stores (session, config, dev settings)
- i18next + react-i18next + expo-localization; languages `de-CH` and `en`
- react-hook-form + zod 4 (zod schemas also validate mock responses against the contract; zod's native JSON Schema output generates the OpenAPI file)
- date-fns + @date-fns/tz for hub-timezone time math and formatting (not `Intl`, so Hermes iOS/Android output is identical)
- expo-secure-store (tokens), expo-local-authentication (biometric lock), expo-notifications (push), AsyncStorage (config cache, mock state, dev settings; never secrets)
- Tests: Jest (jest-expo) for app logic; `node:test` via tsx for `packages/contract`; Maestro for end-to-end flows
- ESLint 9 (pinned: eslint-plugin-react does not support ESLint 10 yet) with `react/jsx-no-literals` to catch hardcoded strings; Prettier at the root

Third parties chosen for later (phase 3), **mocked now behind interfaces**:

| Concern | Vendor | Interface |
|---|---|---|
| Auth (Apple, Google, email OTP) | Supabase Auth | `AuthProvider` |
| Phone verification (SMS) | Twilio Verify (via backend) | part of `GymHubApi` |
| Payments (card, Apple Pay, Google Pay, TWINT) | Stripe | `PaymentProvider` |
| ID + liveness check | Swiss vendor, e.g. PXL Vision (TBD-43) | `IdVerificationProvider` |
| Door lock | TBD-24 | `AccessProvider` |
| Crash reporting / analytics | Sentry / PostHog EU (behind consent) | `Telemetry` |

Do not add other third-party services or heavy dependencies without asking Mathieu first.

## Architecture rules

- The app talks only to the `GymHubApi` interface. Two implementations: `MockApi` (in-memory, seeded from JSON, 200–800 ms simulated latency, switchable errors) and `HttpApi` (later). Selected by build flag / env.
- The contract in `packages/contract` is the single source of truth for shapes. Change it first, then the mock and the app.
- Every vendor SDK sits behind its own interface with a mock implementation.
- Config comes from `GET /config` (mock: `config.json`), cached on device, with built-in defaults.
- **Dev menu** (debug builds and a hidden "demo mode"): simulated clock, ID-verification outcome, payment success/failure, user level, user role, language, API error injection. This is essential for live demos. Open it with the purple DEV button; in release builds, unlock demo mode by tapping the version on the Profile tab 7 times.
- **Rule-derived values come from the API**, never computed in the UI: prices, booking-readiness, cancellation deadlines, refund amounts, access windows. In phase 1 `MockBackend` computes them, as the real backend will.
- **Time-based states are derived from the clock on read** (booking in progress/completed, ID review decided), so the simulated clock drives every demo scenario.
- **Mock-only shortcuts** (keep the UI written for the real flow): OTP code is always `000000`; phone counts as verified 5 s after `startPhoneVerification`; ID review decides 5 s after the fake scan; coach applications auto-approve after 10 s; payment and ID SDK sheets are native alerts.

## Phase 1 simplifications

To keep the demo moving, these are intentionally simple; the contract and interfaces already support the real flow:

- Payment is a "Pay now" button using the default saved card. `PaymentProvider` (mock) is only used to add a test card and to simulate 3-D Secure.
- Phone verification may skip the code screen: show "Verifying…" and wait for the mock auto-verify.
- Sign-in on the demo phone can go through the dev menu ("Sign in as …") until the auth screens exist.

## Conventions

- **Requirement IDs** (e.g. `BOOK-04`) from the spec go in code comments, test names and commit messages.
- **Config keys** (e.g. `cfg.booking.max_advance_days`) are never hardcoded.
- **Money**: CHF as integer Rappen (1 CHF = 100). Format only at display time.
- **Time**: always the hub's timezone (Europe/Zurich), ISO 8601 with offsets, 24-hour clock. DST must not break the slot grid.
- **No hardcoded user-visible strings.** Everything goes through i18n; layouts must tolerate German strings ~30% longer.
- Accessibility: colour is never the only signal; support dynamic type.
- `TBD-xx` items: implement the proposed default from the spec and leave a `// TBD-xx` comment.

## Working agreements

- Mathieu is a senior developer. Delegate to him when it is faster or needs a decision: infra, CI, accounts (Apple, Google, Expo), vendor choices, anything needing credentials.
- Work flow by flow (vertical slices), each with tests, in small commits that reference requirement IDs.
- Before a large feature, propose a short plan and wait for approval.
- Keep the app runnable on a phone at all times (`pnpm --filter mobile start`, scan the QR code).
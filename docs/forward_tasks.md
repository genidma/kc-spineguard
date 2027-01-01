# Forward Engineering Task Tracker (kc-spineguard)

> [!TIP]
> ### ❤️ THE WHY: Purpose, Humanity & Impact
> Empowering individuals living with sciatica to reclaim control, prevent debilitating flare-ups, and track progress with dignified, reliable personal health data.

---

## 🎯 Current Operational Focus

```diff
+ ╔════════════════════════════════════════════════════════════════════════════╗
+ ║  ┌──────────────────────────────────────────────────────────────────────┐  ║
+ ║  │ ⏰ TIMESTAMP: 2026-12-23 17:44 EST / 2026-12-23 22:44 UTC            │  ║
! ║  │ 📌 PRIMARY TARGET: #16 — Medication Max 24h Limits & Unit Validation │  ║
+ ║  │ Branch Context: main-dev / main synced (v1.2.1 Released)             │  ║
+ ║  │ Target: LibraryView.tsx, LogEditor.tsx, meds.ts                      │  ║
+ ║  └──────────────────────────────────────────────────────────────────────┘  ║
+ ╚════════════════════════════════════════════════════════════════════════════╝
+ ╔═════════════════════════════════════════════════════╗
+ ║  ┌───────────────────────────────────────────────┐  ║
+ ║  │ 🎯 NEXT PRIORITY 1: #2 — Weight / BMI / IBW   │  ║
+ ║  └───────────────────────────────────────────────┘  ║
+ ╚═════════════════════════════════════════════════════╝
```

> [!IMPORTANT]
> **v1.2.1 Released:** The `v1.2.1` production release is published on GitHub at [v1.2.1 Release](https://github.com/genidma/kc-spineguard/releases/tag/v1.2.1) — see full notes in [v1.2.1.md](release_notes/v1.2.1.md) and diff at [v1.2.0...v1.2.1](https://github.com/genidma/kc-spineguard/compare/v1.2.0...v1.2.1).

---

### 📋 High-Level Action Checklist

| Priority | Issue / Task | Description | Status | Target / Destination |
| :---: | :--- | :--- | :--- | :--- |
| <span style="color:#0051ae;font-weight:bold;">📌 🎯 (Active)</span> | **<span style="color:#0051ae;">#16 (Highest)</span>** | **Investigate medication max 24h capacity limits & unit scale validation** | 🟢 **Ready to Implement** | `LibraryView.tsx`, `LogEditor.tsx`, `meds.ts` |
| ✅ | **#14 (Completed)** | IP Security Log (Blaze + $1 spend cap) & MFA QR code parity | ✅ **CLOSED (2026-12-20 23:19 EST)** | `ProfileView.tsx`, `functions/index.js` (`v1.2.0`) |
| ✅ | **[#55](https://github.com/genidma/kc-spineguard/issues/55) (Child of `#14`)** | Keep MFA enabled on backup-code login, warn remaining count, allow backup-code disable | ✅ **CLOSED (`v1.2.1` · PR `#56`, `#57`)** | `App.tsx`, `ProfileView.tsx`, `mfa.ts`, `profileService.ts`, `totp.ts` |
| ✅ | **[#59](https://github.com/genidma/kc-spineguard/issues/59) (Completed)** | Server-side per-session TOTP MFA (`mfaApi`, custom claims, fail-closed, local QR, path-filtered CI) | ✅ **CLOSED (`v1.2.1` · PR `#60`, `#62`)** | `functions/mfa.js`, `firestore.rules`, `src/lib/mfaService.ts`, CI |
| ✅ | **[#61](https://github.com/genidma/kc-spineguard/issues/61) (Completed)** | Dependabot alerts `#66` (`hono >= 4.13.26`) & `#67` (`uuid ^11.1.0`) — 0 audit vulns | ✅ **CLOSED (`v1.2.1` · PR `#67`, clean lockfile)** | `package.json`, `functions/package.json` |
| ✅ | **#23 (Completed)** | Automate Cloud Functions deployment via GitHub Actions | ✅ **CLOSED (2026-12-20 22:58 EST)** | `.github/workflows/firebase-hosting-merge.yml` (`v1.2.0`) |
| 🧹 | **Maintenance Chore** | Upgrade `firebase-functions` & `firebase-admin` major versions in `functions/` | 💡 Queued | `functions/package.json`, `functions/index.js` |
| 🔕 | **[#82](https://github.com/genidma/kc-spineguard/issues/82)** | Add Firebase Cloud Messaging for background push reminders | 💡 Queued | `src/lib/reminders.ts`, `public/sw.js`, `ProfileView.tsx` |
| 🐞 | **[#83](https://github.com/genidma/kc-spineguard/issues/83)** | Add client-side error tracking (Sentry) for production visibility | 💡 Queued | `main.tsx`/`App.tsx`, Sentry SDK |
| 🎭 | **[#84](https://github.com/genidma/kc-spineguard/issues/84)** | Add Playwright E2E tests to GitHub Actions CI | 💡 Queued | `.github/workflows/`, `tests/` |
| 🐛 | **[#85](https://github.com/genidma/kc-spineguard/issues/85)** | TOTP/MFA broken — `functions/node_modules` missing, `firebase-admin` cannot load | 🟢 **Awaiting your verification** | `functions/`, `npm ci --prefix functions` restored 209 packages, 13/13 tests pass |
| 🌿 | **#15 (Completed)** | Adopt dual-branch git workflow (`main-dev` staging -> `main` sync) | ✅ **COMPLETED (2026-11-14 17:43 EST)** | `main-dev` created & README updated |
| 🔏 | **Commit Verification** | Configure SSH commit signing for verified badges (Key title in notes) | ✅ **COMPLETED (2026-11-14 17:18 EST)** | Cloud git config / GitHub keys (`1decf1b`) |
| 🥇 | **[#7](https://github.com/genidma/kc-spineguard/issues/7) (Completed)** | Redesign cognition tracker & trends (memory metric & brain fog scale; incl. med-to-cognition overlay) | ✅ **CLOSED (2026-12-21 · PR `#38`)** | LogEditor, TrendsView (relates to #5) |
| 🌐 | **Personal Repo Showcase** | Showcase `kc-spineguard` with Today Dashboard & Asian Squat screenshots ([genidma/genidma#4](https://github.com/genidma/genidma/issues/4)) | ✅ **COMPLETED (2026-11-14 17:06 EST)** | `genidma/genidma` profile README (`fd095b6`) |
| 🥈 | **#13 (Completed)** | Add exercise ball as an ergonomic aid under Log Posture | ✅ **COMPLETED (2026-11-14 18:53 EST)** | PR #17 merged (`3adf624`) |
| 🥉 | **#2 (High)** | Track logged weight against height & gender ratio (BMI / IBW) | 🟡 Backlog | Profile, Weight Log & Trends View |
| 4️⃣ | **#9 (High)** | 3D anatomical body map with pinpoint pain & clinical agent supervision | 💡 Queued | Profile 3D Body Map, Multi-Agent Engine |
| 🔒 | **[#64](https://github.com/genidma/kc-spineguard/issues/64) (Low / Optional)** | Tighten Cloud Functions runtime IAM, Artifact Registry guardrails & CI path-filter smoke test | 🟡 Queued (Non-Critical) | GCP IAM, Artifact Registry, GitHub Actions |
| ✅ | **[#3](https://github.com/genidma/kc-spineguard/issues/3) (Completed)** | Multi-factor authentication (MFA) server-side enforcement (app-level TOTP shipped via `#59`/`#55`; SMS / Identity Platform deferred to future paid-tier pricing) | ✅ **CLOSED (2026-12-23 · 4/4 Zero Open)** | `functions/mfa.js`, `firestore.rules` |
| 6️⃣ | **#10 (Completed)** | Trends: Stretch (adaptive time grouping + Daily Stretches breakdown) | 🟢 Closed Candidate | TrendsView (`src/components/TrendsView.tsx`) |
| ✅ | **[#33](https://github.com/genidma/kc-spineguard/issues/33) (Completed)** | Pain relief (`painMgmt`) analytics & effectiveness in Trends | ✅ **CLOSED (2026-12-21 · PR `#40`, `#51`)** | `TrendsView.tsx`, `painMgmt.ts` |
| ✅ | **[#34](https://github.com/genidma/kc-spineguard/issues/34) (Completed)** | Pain breakdown (`Pain patterns & body map`), intraday `1d`–`3d` & visual pain-over-time | ✅ **CLOSED (2026-12-21 · PR `#41`)** | `TrendsView.tsx`, `PainBodyHeatmap.tsx`, `pain.ts` |
| ✅ | **[#35](https://github.com/genidma/kc-spineguard/issues/35) (Completed)** | Mood tags breakdown, semantic color scheme & cascading dot overlay | ✅ **CLOSED (2026-12-21 · PR `#39`, `#53`)** | `TrendsView.tsx`, `mood.ts` |
| ✅ | **[#36](https://github.com/genidma/kc-spineguard/issues/36) (Completed)** | Stretch Trends follow-up (`painBefore`/`painAfter` delta, multi-day) | ✅ **CLOSED (2026-12-21 · PR `#42`)** | `TrendsView.tsx`, `LogEditor.tsx`, `stretch.ts` |
| ⏳ | **[#46](https://github.com/genidma/kc-spineguard/issues/46)** | Fall Trends enhancements (`FallData.location`, cause/location/injury breakdown, chart markers) | ⏳ Deferred | `TrendsView.tsx`, `logMeta.ts` |
| 📉 | **[#47](https://github.com/genidma/kc-spineguard/issues/47)** | Pain-medication analytics (`reliefAfter`, `dose` vs `maxDailyDose`, per-med/`kind`, overrides, `scheduleTimes`; excludes non-pain meds per `#20`) | 📉 Deprioritized | `TrendsView.tsx`, `meds.ts` |
| 🅿️ | **[#48](https://github.com/genidma/kc-spineguard/issues/48)** | Profile goal reference lines (`stretchMinutesPerDay`, `postureChecksPerDay`) | 🅿️ Parked / Later | `TrendsView.tsx`, `Settings['goals']` |
| 🅿️ | **[#49](https://github.com/genidma/kc-spineguard/issues/49)** | Medical profile context (`affectedSide`, `onsetDate`) in Trends | 🅿️ Parked / Later | `TrendsView.tsx`, `PainBodyHeatmap.tsx` |
| 🅿️ | **[#21](https://github.com/genidma/kc-spineguard/issues/21)** | Posture data not coming up in Trends | 🅿️ Parked / Later | `TrendsView.tsx` (scope documented in `#21`) |
| ✅ | **[#5](https://github.com/genidma/kc-spineguard/issues/5) (Completed)** | Mood & cognition intraday points & 1–5 emoji labels | ✅ **CLOSED (2026-12-21 · 3/3 Zero Open)** | `TodayView.tsx`, `HistoryView.tsx`, `TrendsView.tsx` |
| 8️⃣ | **#6 (Completed) & #8 (Review)** | Deep flat-foot squat & auto-log completed; sequential 90° motion review | ✅ **#6 CLOSED** / 🟢 **#8 Ready** | `src/components/StretchVisual.tsx`, Library |
| ✅ | **[#1](https://github.com/genidma/kc-spineguard/issues/1) (Completed)** | Upgrade to Blaze plan & deploy Cloud Function `logUserIP` (Unblocks #14) | ✅ **CLOSED (2026-12-21 · `v1.2.0`)** | Cloud Functions (`logUserIP`) on Blaze |
| 🏆 | **#12 (Completed)** | Open Source Preparation: Public visibility switch, MIT License & audit sign-off | ✅ **COMPLETED WIN (2026-11-14 16:52 EST / 21:52 UTC)** | GitHub repo public |

---

### 🏆 Recently Completed Milestones

- [x] **MFA Server-Side Enforcement & Identity Platform Evaluation (Issue #3)**: Closed 4/4 ✅ Zero Open after shipping server-side TOTP (#59) + backup codes (#55) and documenting Blaze prerequisites; deferred paid SMS / native Identity Platform MFA until future paid-tier pricing evaluation at **December 23, 2026 — 5:44 PM EST / 22:44 UTC**.
- [x] **v1.2.1 Production Release (`#7`, `#33`–`#36`, `#55`, `#59`, `#61`)**: Finalized Trends analytics wave, shipped server-side per-session TOTP MFA + local QR + path-filtered 2nd-Gen Cloud Functions CI/CD (PR `#60` / `#62`, `06c7c94`, live-verified on mobile), patched Dependabot alerts `#66` (`hono@4.13.28`) & `#67` (`uuid@11.1.1`) with clean self-contained `functions/package-lock.json` (`0` vulnerabilities in root & `functions/`), passing `10/10` unit files (`51/51` tests), `13/13` Cloud Functions tests, `lint`, and `build` at **December 23, 2026 — 5:15 PM EST / 22:15 UTC**.
- [x] **v1.2.1-Draft: Trends Analytics Wave & Card Ergonomics (`#7`, `#33`–`#36`)**: Shipped Cognition redesign + Med overlay (PR `#38`), Mood tags & cross-domain correlations (PR `#39`), non-med Pain relief analytics (PR `#40`), Pain breakdown + intraday `1d`–`3d` + posterior 2D SVG body heatmap (PR `#41`), Stretch pre/post pain delta + multi-day breakdown (PR `#42`), and Trends card reordering (PR `#44`, `fdf210c`), passing `35/35` unit tests (`8/8` files); opened draft release notes in `docs/release_notes/v1.2.1-draft.md` at **December 21, 2026 — 6:57 AM EST / 11:57 UTC**.
- [x] **Live Security Audit & KC Rhythm Parity Analysis (Issue #1, #3, #14)**: Verified live endpoint contrast (`kc-rhythm` 401 active vs. `kc-spineguard` 404 undeployed). Clarified task split between immediate client QR code UI (#14), Blaze Cloud Function deployment (#1), and long-term Identity Platform token gating (#3) at **November 25, 2026 — 6:06 PM EST / 23:06 UTC**.

- [x] **Automated Stretch Hold Logging (Issue #6)**: Implemented instant auto-logging to Firestore (`History` and `Trends`) upon timer countdown completion with visual emerald confirmation badge, merged via PR #18 into `main-dev` and fast-forwarded to `main` at **November 14, 2026 — 7:13 PM EST / 00:13 UTC** (`6ba2998`).
- [x] **Dotfiles Workflow Tiering (Direct vs. PR Flow)**: Updated `git-branching-workflow` in `dotfiles` (`11b1cd1`) defining Tier 1 (Direct to `main-dev` for rapid fixes) and Tier 2 (Topic Branch & PR for large features/CI isolation).
- [x] **Ergonomic Posture Aids: Exercise Ball (Issue #13)**: Added stability / exercise ball option to `POSTURE_AIDS` in `src/lib/logMeta.ts`, verified modal chip rendering and build, merged via PR #17 into `main-dev` and fast-forwarded to `main` at **November 14, 2026 — 6:53 PM EST / 23:53 UTC** (`3adf624`).
- [x] **Repository-Wide Checklist Item Count Ledgers**: Executed comprehensive item audit across all 12 open issues (#1–#16), publishing signed Open vs. Closed Snapshots and open-item balance sheets across all containers at **November 14, 2026 — 6:50 PM EST / 23:50 UTC** (`task-255`).
- [x] **Dual-Branch Staging Workflow (Issue #15)**: Created and published `main-dev` branch to origin, updated repository contributing guidelines in README to direct all PRs and development to `main-dev` first prior to `main` release promotion at **November 14, 2026 — 5:43 PM EST / 22:43 UTC** (`5d3828f`).
- [x] **Commit Signing & Verification**: Configured SSH commit signing for verified GitHub badges (`1decf1b`) at **November 14, 2026 — 5:18 PM EST / 22:18 UTC**.
- [x] **Personal Profile Showcase ([genidma/genidma#4](https://github.com/genidma/genidma/issues/4))**: Showcased `kc-spineguard` on `@genidma` personal GitHub profile README with Today recovery dashboard and Asian squat / Malasana kinematic timer screenshots (`fd095b6`) at **November 14, 2026 — 5:06 PM EST / 22:06 UTC**.
- [x] **v1.1.0-Cycle: Issue #12 (Open Source Release & Public Visibility Switch)**: Transitioned repository visibility from Private to **PUBLIC** on GitHub with standard MIT License (2026, `genidma`), hardened `.gitignore`, and dual-agent security audit sign-off at **November 14, 2026 — 4:52 PM EST / 21:52 UTC** (`3b30365`) 🌐🎉🏆
- [x] **v1.1.0 Production Release Cut**: Official release tagged with high-res Playwright screenshots, automated visual walkthrough, and full changelog ([v1.1.0](https://github.com/genidma/kc-spineguard/releases/tag/v1.1.0)) ✅
- [x] **v1.1.0-Cycle: Issue #8 & #6 (Sequential Motion $\to$ Slow 90° Calculus Camera Orbit/Tilt & Deep Hip Joint)**: Full step-synced motion followed by slow $0^\circ \to -12^\circ \to 90^\circ$ camera orbit/tilt & stretch-zone zoom for Malasana and Seated Spinal Twist, plus $>138^\circ$ ball-and-socket hip flexion for Knee-to-Chest (`Argon High` & `gemini-3.8-flash-low`) ✅
- [x] **v1.1.0-Cycle: Issue #6 (Deep Flat-Foot Squat / Malasana)**: Added clinical Malasana stretch with 30s hold and step-by-step form guidance (`75eebe5`) ✅
- [x] **v1.1.0-Cycle: Issue #5 (Mood & Cognition Intraday Points & Emojis)**: Numerical 1–5 labels under emojis in modal and exact matching emojis on Trends Y-axis (`7377bd8`, `278ca6f`) ✅
- [x] **v1.1.0-Cycle: Dependabot Vulnerability Zero**: Resolved 28 dependencies to 0 vulnerabilities (`fa86bfb`) ✅
- [x] **v1.1.0-Cycle: Issue #4 (Trends Date Ranges & UI Layout)**: Added 1d, 2d, 3d, 7d, 30d, 90d, 180d date ranges and streamlined header layout (`e88fc9f`, `7ca6bb3`) ✅
- [x] **v1.0.0 Initial Production Release**: Full app scaffolding, 9 log types, dose safety engine, guided sciatica stretches + timer, profile settings, offline Firestore sync, and live Firebase Hosting deployment (`75cdfb6`, `v1.0.0`) ✅
- [x] **v1.1.0 Inception**: Draft release notes initialized with start timestamp 11:56 AM EST / 16:56 UTC (`c3adf19`) ✅

---

## 📋 Task Matrix

### 1. #6 — Add Deep Flat-Foot Squat (Malasana) Stretch
- **In-Issue Search String ➡️ :** `'[DEEP-SQUAT-STRETCH]'`
- **Assignee:** `@genidma` (Lead) / `AGY` (`gemini-3.8-flash-low` & `Argon High`)
- **Status:** 🟢 Implemented (Closed Candidate — awaiting user sign-off)
- **Key Deliverables:**
  - Added "Deep flat-foot squat (Malasana)" to `BUILT_IN_STRETCHES` in `src/lib/stretches.ts`
  - Includes hold timer and 4-step lumbar decompression instructions with synchronized highlights

### 2. #7 — Redesign Cognition Tracker & Trends
- **In-Issue Search String ➡️ :** `'[COGNITION-REDESIGN]'`
- **Assignee:** `@genidma` (Lead) / `AGY` (Antigravity)
- **Status:** ✅ Closed (2026-12-21 · PR `#38`, `4/4` Zero Open)
- **Key Deliverables:**
  - Add missing `memory` line to Trends chart
  - Address scale inversion dilemma for brain fog (clear vs foggy polarity)
  - Prevent visual overlap between mood and 3 cognitive metrics

### 3. #8 — Animated SVG & CSS Stretch Illustrations
- **In-Issue Search String ➡️ :** `'[STRETCH-ANIMATIONS]'`
- **Assignee:** `@genidma` (Lead) / `AGY` (`Argon High` & `gemini-3.8-flash-low`)
- **Status:** 🟢 Implemented (Closed Candidate — awaiting user sign-off)
- **Key Deliverables:**
  - Reference architecture documented in `docs/stretch_animations_design.md`
  - Realistic contoured anatomical figures and 60fps joint kinematics for all 10 stretches in `src/components/StretchVisual.tsx`

### 4. #2 — Track Weight Against Height & Gender Ratio
- **In-Issue Search String ➡️ :** `'[TRACK-WEIGHT-RATIO]'`
- **Assignee:** `@genidma` (Lead) / `AGY` (Antigravity)
- **Status:** 🟡 Backlog
- **Key Deliverables:**
  - Gender selector in Profile (`Female`, `Male`, `Other / Prefer not to say`)
  - Height editor in Profile (`cm` / `in`)
  - Gender-adjusted healthy target weight calculation (Devine/Robinson IBW + BMI band)
  - Visual target band on the Weight Trends chart
  - Distance-to-target indicator on the Weight quick-log modal

---

> [!TIP]
> ### 🏆 MAJOR WIN: REPOSITORY IS OFFICIALLY PUBLIC & OPEN SOURCE!
> **Exact Transition Timestamp:** November 14, 2026 — 4:52 PM Eastern (EST) / 21:52 UTC  
> **Work Session Times:**
> - **Morning Resumption (v1.1.0 Cycle):** 11:56 AM Eastern (EST) / 16:56 UTC
> - **Public Open-Source Release Transition:** 4:52 PM Eastern (EST) / 21:52 UTC
> - **Active Work Session:** ~5 hours of focused feature velocity, biomechanical kinematics, security audits, and release execution.  
> **Status:** 🌐 **PUBLIC** ([https://github.com/genidma/kc-spineguard](https://github.com/genidma/kc-spineguard))  
> **Milestone Completed:** Issue #12 closed with standard MIT License (2026, `genidma`) and full dual-agent security audit sign-off!

---

## 📌 Initiative Metadata & Lineage

- **Initiative:** `kc-spineguard` Production Release & Lifecycle Roadmap
- **Status:** Active (v1.2.1 Released)
- **Repository:** `genidma/kc-spineguard`
- **Production URL:** [https://kc-spineguard.web.app](https://kc-spineguard.web.app)
- **Active Release:** [v1.2.1](https://github.com/genidma/kc-spineguard/releases/tag/v1.2.1) · **Changelog:** [v1.2.0...v1.2.1](https://github.com/genidma/kc-spineguard/compare/v1.2.0...v1.2.1)

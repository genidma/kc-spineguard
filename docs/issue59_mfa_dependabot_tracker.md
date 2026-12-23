# Issue #59 + Dependabot Tracker

**Repo:** `genidma/kc-spineguard`  
**Branch workflow (per issue #59 handoff):** branch off `main-dev`, open PR into `main-dev` (do not push directly to `main`, do not delete `main-dev`).  
**Requested workflow note:** User asked to use `.gemini git-workflow` skill; no `.gemini` git-workflow skill is available in this OpenCode session/repo. Follow the repo’s `main-dev` PR workflow instead.

---

## 1) Active: Issue #59 — “totp mfa” (OPEN)
- **URL:** https://github.com/genidma/kc-spineguard/issues/59
- **Problem:** On mobile, app can drop auth session (~1-2h / resume) but does not prompt for TOTP MFA again on re-login; MFA appears bypassed.
- **Confirmed code reality (current repo):**
  - IP logging is server-side (`functions/index.js` -> `logUserIP`, `/api/log-ip` rewrite). 
  - **MFA/TOTP is still client-side** (not server-enforced): `src/lib/totp.ts` + local profile fields in Firestore (`mfaEnabled/mfaSecret/mfaBackupCodes`) + `localStorage` flag `mfa_verified_<uid>`.
  - `src/App.tsx` trusts localStorage verification and fail-opens on profile fetch errors (`.catch(() => setMfaVerified(true))`).
  - `src/hooks/useAuth.ts` clears `mfa_verified_*` only on explicit logout (not on login / auth-null transition).
  - `firestore.rules` allow owner read/write to `/users/{uid}` (MFA fields client-managed).

### Root cause (from issue handoff, validated against code)
1. **Session-unbound local MFA flag** (`localStorage mfa_verified_<uid>='true'`) survives implicit sign-out/session loss; next login skips `MfaGate`.
2. **Fail-open profile/MFA checks** (profile fetch errors/defaults can bypass MFA gate).
3. **Mobile auth session loss** likely persistence/resume behavior (needs device/browser confirmation); no app auto-logout timer found.

### Chosen direction (1-line)
**Implement Option A (recommended): real server-side per-session TOTP MFA (Cloud Functions + Firebase Auth custom claims bound to `auth_time` + fail-closed client/rules), because current MFA is only client-side and bypassable after implicit session loss.**

### Option A implementation checklist
- [ ] Create branch from `main-dev` for #59.
- [ ] **Functions (server-side MFA):** add `functions/mfa.js`, `functions/totp.js`, `functions/clientIp.js` (or equivalent), export `mfaApi` in `functions/index.js` (2nd gen options, `us-central1`, limited instances/timeout).
- [ ] Store secrets/hashes server-only in `/user_mfa_secrets/{uid}`; lazy-migrate legacy `/users/{uid}.mfaSecret/mfaBackupCodes`.
- [ ] Per-session MFA unlock via custom claims (`mfaEnabled`, `mfaAuthTimes` includes login `auth_time`); enforce verify/disable/backup redemption server-side.
- [ ] Keep #55 behavior: backup-code verify keeps MFA enabled, removes only redeemed hash, returns remaining count; disable accepts TOTP or backup code.
- [ ] Add rate/lockout handling (5 failed / 15 min) with transaction-safe counters; keep Admin Auth calls outside transactions.
- [ ] **Client:** add `src/lib/mfaService.ts` (`checkSessionMfaState`, fail-closed offline fallback to cached token result only), update `App.tsx` to gate on server session state (remove localStorage trust), update `useAuth.ts` logout to call `/api/mfa/logout` best-effort + clear legacy local keys, update `ProfileView.tsx` to use server endpoints and local QR generation.
- [ ] **Rules/routing/config:** block client access to `/user_mfa_secrets/{uid}`; enforce per-session MFA claims on protected user data; block client writes to legacy MFA fields; add `/api/mfa/**` rewrite (`firebase.json`) + Vite dev proxy.
- [ ] **Tests/verification:** `npm run lint`, `npm run test:unit`, `npm test --prefix functions` (if added), `npm run build`.
- [ ] Manual checks: implicit sign-out recovery prompts TOTP; offline wake-up fails closed; backup-code flow preserves MFA + remaining count (#55).
- [ ] Open PR to `main-dev` referencing #59.

### Status
- [x] Issue inspected and root cause confirmed against current code.
- [x] “Work started” comment posted on issue #59 (https://github.com/genidma/kc-spineguard/issues/59#issuecomment-8004870276).
- [ ] Fix implemented.
- [ ] PR opened.
- [ ] Verified/closed.

---

## 2) Next: Dependabot alert (after #59)
- **Open alert:** #66 (low) — `hono` `< 4.13.26` (patched `4.13.26`)
  - **URL:** https://github.com/genidma/kc-spineguard/security/dependabot/66
  - **Manifest:** `package-lock.json`
  - **Summary:** Hono AWS Lambda adapter Host-header/path confusion issue.
- **Other alerts (#65 down to older):** currently `fixed` (per GitHub Dependabot API).

### Dependabot plan
- [ ] Confirm where `hono` is pulled from (direct/transitive) in lockfile.
- [ ] Update dependency to patched version (`>=4.13.26`) with minimal blast radius.
- [ ] Run lint/tests/build; ensure no regression.
- [ ] Commit/PR to `main-dev` referencing Dependabot #66.

### Status
- [ ] Investigation started.
- [ ] Fix implemented.
- [ ] Alert resolved.

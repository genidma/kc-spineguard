const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { buildApp } = require("../mfa");
const { generateTOTP, hashBackupCode } = require("../totp");

const DELETE_SENTINEL = Symbol("delete");
const TIMESTAMP_SENTINEL = Symbol("serverTimestamp");

function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = cloneValue(v);
    }
    return out;
  }
  return value;
}

function applySet(existing, data, options) {
  const next = options?.merge && existing ? cloneValue(existing) : {};
  for (const [k, v] of Object.entries(data)) {
    if (v === DELETE_SENTINEL) {
      delete next[k];
    } else if (v === TIMESTAMP_SENTINEL) {
      next[k] = new Date();
    } else {
      next[k] = cloneValue(v);
    }
  }
  return next;
}

function createMockAdmin(initialDocs = {}, initialClaims = {}) {
  const store = new Map();
  for (const [path, data] of Object.entries(initialDocs)) {
    store.set(path, cloneValue(data));
  }

  const userClaims = new Map();
  for (const [uid, claims] of Object.entries(initialClaims)) {
    userClaims.set(uid, cloneValue(claims));
  }

  const tokenMap = new Map([
    ["token-1000", { uid: "user-1", auth_time: 1000, email: "test@example.com" }],
    ["token-2000", { uid: "user-1", auth_time: 2000, email: "test@example.com" }],
  ]);

  let txQueue = Promise.resolve();

  function makeDocRef(path) {
    const ref = {
      path,
      async get() {
        await Promise.resolve();
        const exists = store.has(path);
        return {
          exists,
          data: () => (exists ? cloneValue(store.get(path)) : undefined),
          ref,
        };
      },
      async set(data, options) {
        await Promise.resolve();
        store.set(path, applySet(store.get(path), data, options));
      },
      async delete() {
        await Promise.resolve();
        store.delete(path);
      },
    };
    return ref;
  }

  const firestoreObj = {
    collection(name) {
      return {
        doc(id) {
          return makeDocRef(`${name}/${id}`);
        },
      };
    },
    runTransaction(fn) {
      const run = txQueue.then(async () => {
        let wrote = false;
        const stagedWrites = [];

        const tx = {
          async get(ref) {
            if (wrote) {
              throw new Error("Firestore transaction requires all reads before writes.");
            }
            // Yield so concurrent requests overlap before the transaction completes.
            await new Promise((resolve) => setTimeout(resolve, 10));
            const exists = store.has(ref.path);
            return {
              exists,
              data: () => (exists ? cloneValue(store.get(ref.path)) : undefined),
              ref,
            };
          },
          set(ref, data, options) {
            wrote = true;
            stagedWrites.push({ op: "set", path: ref.path, data, options });
          },
          delete(ref) {
            wrote = true;
            stagedWrites.push({ op: "delete", path: ref.path });
          },
        };

        const result = await fn(tx);
        for (const w of stagedWrites) {
          if (w.op === "set") {
            store.set(w.path, applySet(store.get(w.path), w.data, w.options));
          } else {
            store.delete(w.path);
          }
        }
        return result;
      });

      txQueue = run.catch(() => {});
      return run;
    },
  };

  function firestoreFn() {
    return firestoreObj;
  }
  firestoreFn.FieldValue = {
    delete: () => DELETE_SENTINEL,
    serverTimestamp: () => TIMESTAMP_SENTINEL,
  };

  const authObj = {
    async verifyIdToken(token) {
      const entry = tokenMap.get(token);
      if (!entry) throw new Error("Invalid ID token");
      return {
        ...entry,
        ...(cloneValue(userClaims.get(entry.uid) || {})),
      };
    },
    async getUser(uid) {
      return {
        uid,
        customClaims: cloneValue(userClaims.get(uid) || {}),
      };
    },
    async setCustomUserClaims(uid, claims) {
      userClaims.set(uid, cloneValue(claims));
    },
  };

  return {
    admin: {
      firestore: firestoreFn,
      auth: () => authObj,
    },
    store,
    userClaims,
  };
}

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function api(baseUrl, path, { method = "POST", token = "token-1000", body } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

describe("mfaApi endpoints", () => {
  it("GET /status initializes mfaEnabled: false claim for undefined non-MFA user", async () => {
    const mock = createMockAdmin();
    await withServer(buildApp(mock.admin), async (baseUrl) => {
      const res = await api(baseUrl, "/api/mfa/status", { method: "GET" });
      assert.equal(res.status, 200);
      assert.equal(res.data.enabled, false);
      assert.equal(res.data.verified, true);
      assert.equal(res.data.claimsUpdated, true);
      assert.deepEqual(mock.userClaims.get("user-1"), { mfaEnabled: false });
    });
  });

  it("GET /status lazily migrates legacy /users/{uid} MFA fields and syncs claims", async () => {
    const hash = hashBackupCode("ABCD-1234");
    const mock = createMockAdmin({
      "users/user-1": {
        uid: "user-1",
        mfaEnabled: true,
        mfaSecret: "JBSWY3DPEHPK3PXP",
        mfaBackupCodes: [hash],
      },
    });
    await withServer(buildApp(mock.admin), async (baseUrl) => {
      const res = await api(baseUrl, "/api/mfa/status", { method: "GET" });
      assert.equal(res.status, 200);
      assert.equal(res.data.enabled, true);
      assert.equal(res.data.verified, false);
      assert.equal(res.data.claimsUpdated, true);
      assert.equal(res.data.backupCodesRemaining, 1);

      const secretDoc = mock.store.get("user_mfa_secrets/user-1");
      assert.equal(secretDoc.enabled, true);
      assert.equal(secretDoc.secret, "JBSWY3DPEHPK3PXP");
      assert.deepEqual(secretDoc.backupCodeHashes, [hash]);
      assert.equal(secretDoc.migratedFromLegacy, true);

      const userDoc = mock.store.get("users/user-1");
      assert.equal(userDoc.mfaEnabled, undefined);
      assert.equal(userDoc.mfaSecret, undefined);
      assert.equal(userDoc.mfaBackupCodes, undefined);

      assert.deepEqual(mock.userClaims.get("user-1"), { mfaEnabled: true, mfaAuthTimes: [] });
    });
  });

  it("POST /enroll/start and /enroll/confirm enforce TTL, reject invalid codes with 401, and enable MFA", async () => {
    const mock = createMockAdmin();
    await withServer(buildApp(mock.admin), async (baseUrl) => {
      const started = await api(baseUrl, "/api/mfa/enroll/start", { body: {} });
      assert.equal(started.status, 200);
      assert.match(started.data.secret, /^[A-Z2-7]+$/);
      assert.match(started.data.otpauthUri, /^otpauth:\/\/totp\//);

      // Force pending enrollment expiration (>30 min)
      const doc = mock.store.get("user_mfa_secrets/user-1");
      mock.store.set("user_mfa_secrets/user-1", {
        ...doc,
        pendingCreatedAtMs: Date.now() - 31 * 60 * 1000,
      });
      const expired = await api(baseUrl, "/api/mfa/enroll/confirm", { body: { code: "000000" } });
      assert.equal(expired.status, 400);

      // Start fresh enrollment
      const fresh = await api(baseUrl, "/api/mfa/enroll/start", { body: {} });
      assert.equal(fresh.status, 200);

      const wrongCode = generateTOTP(fresh.data.secret, Date.now() + 10 * 60 * 1000);
      const invalid = await api(baseUrl, "/api/mfa/enroll/confirm", { body: { code: wrongCode } });
      assert.equal(invalid.status, 401);

      const validCode = generateTOTP(fresh.data.secret);
      const confirmed = await api(baseUrl, "/api/mfa/enroll/confirm", { body: { code: validCode } });
      assert.equal(confirmed.status, 200);
      assert.equal(confirmed.data.ok, true);
      assert.equal(confirmed.data.enabled, true);
      assert.equal(confirmed.data.backupCodes.length, 8);
      assert.equal(confirmed.data.backupCodesRemaining, 8);

      assert.deepEqual(mock.userClaims.get("user-1"), { mfaEnabled: true, mfaAuthTimes: [1000] });
    });
  });

  it("POST /verify-totp unlocks auth_time and transactionally locks out after 5 failed attempts", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const mock = createMockAdmin(
      {
        "user_mfa_secrets/user-1": {
          uid: "user-1",
          enabled: true,
          secret,
          backupCodeHashes: [],
          failedAttempts: 0,
          lockoutUntilMs: 0,
        },
      },
      { "user-1": { mfaEnabled: true, mfaAuthTimes: [] } }
    );

    await withServer(buildApp(mock.admin), async (baseUrl) => {
      const validCode = generateTOTP(secret);
      const ok = await api(baseUrl, "/api/mfa/verify-totp", { body: { code: validCode } });
      assert.equal(ok.status, 200);
      assert.deepEqual(mock.userClaims.get("user-1"), { mfaEnabled: true, mfaAuthTimes: [1000] });

      // 5 concurrent invalid attempts from another session
      const wrongCode = generateTOTP(secret, Date.now() + 10 * 60 * 1000);
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          api(baseUrl, "/api/mfa/verify-totp", { token: "token-2000", body: { code: wrongCode } })
        )
      );
      const statuses = results.map((r) => r.status).sort((a, b) => a - b);
      assert.deepEqual(statuses, [401, 401, 401, 401, 429]);

      // Valid code must now be blocked by lockout
      const blocked = await api(baseUrl, "/api/mfa/verify-totp", { token: "token-2000", body: { code: validCode } });
      assert.equal(blocked.status, 429);
    });
  });

  it("POST /verify-backup keeps MFA enabled, returns remaining count, rejects reuse, and handles last code (#55)", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const h1 = hashBackupCode("ABCD-1234");
    const h2 = hashBackupCode("WXYZ-5678");
    const mock = createMockAdmin(
      {
        "user_mfa_secrets/user-1": {
          uid: "user-1",
          enabled: true,
          secret,
          backupCodeHashes: [h1, h2],
          failedAttempts: 0,
          lockoutUntilMs: 0,
        },
      },
      { "user-1": { mfaEnabled: true, mfaAuthTimes: [] } }
    );

    await withServer(buildApp(mock.admin), async (baseUrl) => {
      const first = await api(baseUrl, "/api/mfa/verify-backup", { body: { code: "abcd1234" } });
      assert.equal(first.status, 200);
      assert.deepEqual(first.data, { ok: true, verified: true, mfaEnabled: true, remainingCount: 1 });
      assert.equal(mock.store.get("user_mfa_secrets/user-1").enabled, true);
      assert.equal(mock.store.get("user_mfa_secrets/user-1").secret, secret);

      const reuse = await api(baseUrl, "/api/mfa/verify-backup", { body: { code: "ABCD-1234" } });
      assert.equal(reuse.status, 401);

      const last = await api(baseUrl, "/api/mfa/verify-backup", { token: "token-2000", body: { code: "wxyz-5678" } });
      assert.equal(last.status, 200);
      assert.deepEqual(last.data, { ok: true, verified: true, mfaEnabled: true, remainingCount: 0 });
      assert.equal(mock.store.get("user_mfa_secrets/user-1").enabled, true);
      assert.equal(mock.store.get("user_mfa_secrets/user-1").secret, secret);
      assert.deepEqual(mock.userClaims.get("user-1"), { mfaEnabled: true, mfaAuthTimes: [2000, 1000] });
    });
  });

  it("POST /disable works with TOTP code and with backup code", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const mockTotp = createMockAdmin(
      {
        "user_mfa_secrets/user-1": {
          uid: "user-1",
          enabled: true,
          secret,
          backupCodeHashes: [hashBackupCode("ABCD-1234")],
          failedAttempts: 0,
          lockoutUntilMs: 0,
        },
      },
      { "user-1": { mfaEnabled: true, mfaAuthTimes: [1000] } }
    );
    await withServer(buildApp(mockTotp.admin), async (baseUrl) => {
      const res = await api(baseUrl, "/api/mfa/disable", { body: { code: generateTOTP(secret) } });
      assert.equal(res.status, 200);
      assert.deepEqual(res.data, { ok: true, enabled: false });
      const doc = mockTotp.store.get("user_mfa_secrets/user-1");
      assert.equal(doc.enabled, false);
      assert.equal(doc.secret, undefined);
      assert.deepEqual(doc.backupCodeHashes, []);
      assert.deepEqual(mockTotp.userClaims.get("user-1"), { mfaEnabled: false });
    });

    const mockBackup = createMockAdmin(
      {
        "user_mfa_secrets/user-1": {
          uid: "user-1",
          enabled: true,
          secret,
          backupCodeHashes: [hashBackupCode("SAFE-9999")],
          failedAttempts: 0,
          lockoutUntilMs: 0,
        },
      },
      { "user-1": { mfaEnabled: true, mfaAuthTimes: [1000] } }
    );
    await withServer(buildApp(mockBackup.admin), async (baseUrl) => {
      const res = await api(baseUrl, "/api/mfa/disable", { body: { code: "safe9999" } });
      assert.equal(res.status, 200);
      assert.deepEqual(res.data, { ok: true, enabled: false });
      assert.equal(mockBackup.store.get("user_mfa_secrets/user-1").enabled, false);
      assert.equal(mockBackup.store.get("user_mfa_secrets/user-1").secret, undefined);
      assert.deepEqual(mockBackup.userClaims.get("user-1"), { mfaEnabled: false });
    });
  });

  it("POST /logout removes only caller auth_time and keeps other sessions and mfaEnabled", async () => {
    const mock = createMockAdmin(
      {},
      { "user-1": { mfaEnabled: true, mfaAuthTimes: [1000, 2000] } }
    );
    await withServer(buildApp(mock.admin), async (baseUrl) => {
      const res = await api(baseUrl, "/api/mfa/logout", { token: "token-1000", body: {} });
      assert.equal(res.status, 200);
      assert.equal(res.data.ok, true);
      assert.deepEqual(mock.userClaims.get("user-1"), { mfaEnabled: true, mfaAuthTimes: [2000] });
    });
  });
});

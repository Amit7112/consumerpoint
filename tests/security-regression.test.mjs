import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.mjs";
import { createStore } from "../server/store.mjs";
import { getConfig, projectRoot } from "../server/config.mjs";

test("Consumer Point: Phase 1 Critical Security Regression Test Suite", async (t) => {
  // Verify unprovisioned store has NO hardcoded admin or technician passwords
  await t.test("0. Default unprovisioned store rejects all legacy hardcoded passwords", async () => {
    const cleanDir = await mkdtemp(join(tmpdir(), "cp-clean-store-"));
    const cleanStore = createStore(
      getConfig({
        dataDir: cleanDir,
        encryptionKey: "c".repeat(64),
        production: true,
        siteUrl: "https://consumerpoint.example",
        allowedOrigins: [],
      }),
    );
    try {
      assert.equal(cleanStore.authenticateAdmin("admin", "Admin@CP2026!"), null);
      assert.equal(cleanStore.authenticateAdmin("admin", "admin"), null);
      assert.equal(cleanStore.authenticateAdmin("admin", "admin123"), null);
      assert.equal(cleanStore.authenticateTechnician("UPTECH0008", "Tech@CP2026!"), null);
      assert.equal(cleanStore.authenticateTechnician("UPTECH0008", "1234"), null);
      assert.equal(cleanStore.authenticateTechnician("UPTECH0008", "tech123"), null);
    } finally {
      cleanStore.close();
      await rm(cleanDir, { recursive: true, force: true });
    }
  });

  const dataDir = await mkdtemp(join(tmpdir(), "cp-security-test-"));
  const adminPass = "TestAdmin#2026!Secure";
  const techPass = "TestTech#2026!Secure";
  const config = getConfig({
    dataDir,
    encryptionKey: "a".repeat(64),
    production: false,
    siteUrl: "http://localhost:3000",
    allowedOrigins: [],
    adminBootstrapPassword: adminPass,
  });
  const store = createStore(config);
  store.setTechnicianPassword("UPTECH0008", techPass);

  const instance = createApp({
    config,
    store,
    challengeMinAgeMs: 0,
    authLimit: 5,
  });

  const server = instance.app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const postJson = async (path, body, headers = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data, headers: res.headers };
  };

  const getJson = async (path, headers = {}) => {
    const res = await fetch(`${baseUrl}${path}`, { headers });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  };

  const putJson = async (path, body, headers = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  };

  try {
    // =========================================================================
    // 1. ADMIN AUTHENTICATION HARDENING
    // =========================================================================
    await t.test("1. Admin: All hardcoded passwords and bypasses are rejected", () => {
      assert.equal(store.authenticateAdmin("admin", "admin"), null, "'admin' must be rejected");
      assert.equal(store.authenticateAdmin("admin", "admin123"), null, "'admin123' must be rejected");
      assert.equal(store.authenticateAdmin("admin", "Admin@CP2026!"), null, "Legacy default must be rejected");
      assert.equal(store.authenticateAdmin("admin", ""), null, "Empty password must be rejected");
      assert.equal(store.authenticateAdmin("admin", " "), null, "Whitespace password must be rejected");
      assert.equal(store.authenticateAdmin("admin", "WrongPass123!"), null, "Incorrect password must be rejected");
      assert.equal(store.authenticateAdmin("nonexistent", adminPass), null, "Unknown username must be rejected");
      assert.equal(store.authenticateAdmin(null, adminPass), null, "Null username must be rejected");
      assert.equal(store.authenticateAdmin("admin", null), null, "Null password must be rejected");
    });

    await t.test("2. Admin: Valid provisioned hashed credentials authenticate properly", () => {
      const admin = store.authenticateAdmin("admin", adminPass);
      assert.ok(admin, "Admin should authenticate with provisioned password");
      assert.equal(admin.username, "admin");
      assert.equal(admin.role, "admin");
      assert.ok(admin.token_version >= 1, "Admin object should have valid token_version");
    });

    // =========================================================================
    // 2. TECHNICIAN AUTHENTICATION & PROVISIONING HARDENING
    // =========================================================================
    await t.test("3. Technician: All insecure defaults, PINs and bypasses are rejected", () => {
      const techId = "UPTECH0008"; // phone 7052597047
      assert.equal(store.authenticateTechnician(techId, ""), null, "Empty password must be rejected");
      assert.equal(store.authenticateTechnician(techId, "   "), null, "Whitespace password must be rejected");
      assert.equal(store.authenticateTechnician(techId, null), null, "Null password must be rejected");
      assert.equal(store.authenticateTechnician(techId, "1234"), null, "Default PIN '1234' must be rejected");
      assert.equal(store.authenticateTechnician(techId, "tech123"), null, "Static 'tech123' must be rejected");
      assert.equal(store.authenticateTechnician(techId, "Tech@CP2026!"), null, "Legacy shared password must be rejected");
      assert.equal(store.authenticateTechnician(techId, "7047"), null, "Last 4 digits of phone must be rejected");
      assert.equal(store.authenticateTechnician(techId, techId), null, "Technician ID as password must be rejected");
      assert.equal(store.authenticateTechnician(techId, "random_wrong"), null, "Wrong password must be rejected");
    });

    await t.test("4. Technician: Provisioned hashed credentials & Admin technician creation", async () => {
      const techById = store.authenticateTechnician("UPTECH0008", techPass);
      assert.ok(techById, "Technician should authenticate with provisioned password");
      assert.equal(techById.id, "UPTECH0008");
      assert.equal(techById.password_hash, undefined, "password_hash must never be leaked");

      const techByPhone = store.authenticateTechnician("7052597047", techPass);
      assert.ok(techByPhone, "Technician should authenticate by 10-digit phone number");
      assert.equal(techByPhone.id, "UPTECH0008");

      // Create technician without password -> unprovisioned (no shared default password)
      const adminToken = instance.createAuthToken({
        userId: "ADM-001",
        username: "admin",
        name: "Consumer Point Lead Administrator",
        role: "admin",
        token_version: store.getAdminTokenVersion("ADM-001"),
      });

      const noPassRes = await postJson(
        "/api/admin/technicians",
        { name: "Unprovisioned Tech", phone: "9988776655" },
        { Authorization: `Bearer ${adminToken}` },
      );
      assert.equal(noPassRes.status, 201);
      assert.equal(noPassRes.data.requiresPasswordSetup, true);
      assert.equal(store.authenticateTechnician(noPassRes.data.item.id, "Tech@CP2026!"), null);
      assert.equal(store.authenticateTechnician(noPassRes.data.item.id, "1234"), null);

      // Short password rejected with 422
      const shortPassRes = await postJson(
        "/api/admin/technicians",
        { name: "Short Pass Tech", phone: "9988776644", password: "short" },
        { Authorization: `Bearer ${adminToken}` },
      );
      assert.equal(shortPassRes.status, 422);

      // Explicit valid password works
      const validPassRes = await postJson(
        "/api/admin/technicians",
        { name: "Provisioned Tech", phone: "9988776633", password: "UniqueTech#2026!" },
        { Authorization: `Bearer ${adminToken}` },
      );
      assert.equal(validPassRes.status, 201);
      assert.equal(validPassRes.data.requiresPasswordSetup, false);
      assert.ok(store.authenticateTechnician(validPassRes.data.item.id, "UniqueTech#2026!"));
    });

    // =========================================================================
    // 3. AUTHENTICATION RATE LIMITING
    // =========================================================================
    await t.test("5. Dedicated Rate Limiting enforces 5-attempt limit with 429 response", async () => {
      for (let i = 1; i <= 5; i++) {
        const res = await postJson("/api/auth/admin/login", {
          username: "admin",
          password: `WrongAttempt_${i}`,
        });
        assert.equal(res.status, 401, `Attempt ${i} should return 401 Unauthorized`);
      }

      const res6 = await postJson("/api/auth/admin/login", {
        username: "admin",
        password: "WrongAttempt_6",
      });
      assert.equal(res6.status, 429, "6th attempt must be blocked with HTTP 429 Too Many Requests");
      assert.match(res6.data.message, /too many login attempts/i);
    });

    // =========================================================================
    // 4. SESSION SECURITY & REVOCATION
    // =========================================================================
    await t.test("6. Authorization: Unauthorized access to protected endpoints is blocked", async () => {
      const noAuth = await getJson("/api/admin/stats");
      assert.equal(noAuth.status, 401, "Admin endpoint without token must return 401");

      const noTechAuth = await getJson("/api/technician/jobs");
      assert.equal(noTechAuth.status, 401, "Technician endpoint without token must return 401");

      const tampered = await getJson("/api/admin/stats", {
        Authorization: "Bearer header.body.invalidSignature1234567890",
      });
      assert.equal(tampered.status, 401, "Tampered signature must return 401");

      const tech = store.getTechnician("UPTECH0008");
      const techToken = instance.createAuthToken({
        techId: tech.id,
        phone: tech.phone,
        name: tech.name,
        role: "technician",
        token_version: store.getTechnicianTokenVersion(tech.id),
      });

      const techOnAdmin = await getJson("/api/admin/stats", {
        Authorization: `Bearer ${techToken}`,
      });
      assert.equal(techOnAdmin.status, 403, "Technician token on admin route must return 403 Forbidden");
    });

    await t.test("7. Session Revocation: Logout immediately invalidates session token", async () => {
      const adminToken = instance.createAuthToken({
        userId: "ADM-001",
        username: "admin",
        name: "Consumer Point Lead Administrator",
        role: "admin",
        token_version: store.getAdminTokenVersion("ADM-001"),
      });

      const accessBefore = await getJson("/api/admin/stats", {
        Authorization: `Bearer ${adminToken}`,
      });
      assert.equal(accessBefore.status, 200, "Token should be valid before logout");

      const logoutRes = await postJson(
        "/api/auth/logout",
        {},
        { Authorization: `Bearer ${adminToken}` },
      );
      assert.equal(logoutRes.status, 200, "Logout request should succeed");
      assert.equal(logoutRes.data.success, true);

      const accessAfter = await getJson("/api/admin/stats", {
        Authorization: `Bearer ${adminToken}`,
      });
      assert.equal(accessAfter.status, 401, "Revoked token must be rejected with 401");
      assert.match(accessAfter.data.message, /session expired or invalid/i);
    });

    await t.test("8. Technician Password Reset & Credential Management", async () => {
      const reset = store.generateTechnicianResetOtp("UPTECH0008");
      assert.ok(reset && reset.otp.length === 6, "OTP should be 6 digits");

      const badOutcome = store.verifyTechnicianResetOtp(
        "UPTECH0008",
        "000000",
        "NewSecurePassword2026!",
      );
      assert.equal(badOutcome.success, false);

      const goodOutcome = store.verifyTechnicianResetOtp(
        "UPTECH0008",
        reset.otp,
        "NewSecurePassword2026!",
      );
      assert.equal(goodOutcome.success, true);

      const oldAuth = store.authenticateTechnician("UPTECH0008", techPass);
      assert.equal(oldAuth, null, "Old password must be rejected");

      const newAuth = store.authenticateTechnician("UPTECH0008", "NewSecurePassword2026!");
      assert.ok(newAuth, "New password must authenticate successfully");
    });

    // =========================================================================
    // 5. FRONTEND: NO CLIENT-SIDE AUTH BYPASS OR DEMO CREDENTIALS IN PORTAL
    // =========================================================================
    await t.test("9. TechnicianPortal.tsx removes offline auth bypass and demo credentials", async () => {
      const portalSrc = await readFile(
        join(projectRoot, "src", "pages", "TechnicianPortal.tsx"),
        "utf8",
      );
      assert.doesNotMatch(portalSrc, /DEMO_TECHNICIANS/);
      assert.doesNotMatch(portalSrc, /INITIAL_DEMO_JOBS/);
      assert.doesNotMatch(portalSrc, /default 1234/);
      assert.doesNotMatch(portalSrc, /tech\.\$\{matched\.id\}\.local/);
    });

    // =========================================================================
    // 6. LEGITIMATE SERVICE & ENQUIRY WORKFLOWS REMAIN FUNCTIONAL
    // =========================================================================
    await t.test("10. Core enquiry and booking pipeline remains fully operational", async () => {
      const tokenRes = await getJson("/api/form-token");
      assert.ok(tokenRes.data.token);

      const enquiryData = {
        name: "Vikram Malhotra",
        phone: "9812345678",
        email: "vikram@example.com",
        city: "Jaunpur",
        pin: "222001",
        category: "Air Conditioners",
        brandModel: "",
        message: "Cooling gas check needed for synthetic test.",
        preferredDate: "",
        contactMethod: "Phone",
        consent: true,
      };

      const submitRes = await postJson("/api/enquiries", {
        kind: "service",
        data: enquiryData,
        token: tokenRes.data.token,
        website: "",
      });

      assert.equal(submitRes.status, 201);
      assert.ok(submitRes.data.reference.startsWith("CP-"));
      const savedEnquiry = store.get(submitRes.data.reference);
      assert.ok(savedEnquiry, "Enquiry should be saved encrypted in store");
      assert.equal(savedEnquiry.data.name, "Vikram Malhotra");
    });

    // =========================================================================
    // 7. PHASE 2A: PER-ACCOUNT RATE LIMITING, OTP HARDENING & PROXY CONFIG
    // =========================================================================
    await t.test("11. Per-account rate limiting blocks targeted admin & technician brute-force", async () => {
      const rlDir = await mkdtemp(join(tmpdir(), "cp-acct-rl-"));
      const rlConfig = getConfig({
        dataDir: rlDir,
        encryptionKey: "d".repeat(64),
        production: false,
        siteUrl: "http://localhost:3000",
        allowedOrigins: [],
        adminBootstrapPassword: adminPass,
      });
      const rlStore = createStore(rlConfig);
      rlStore.setTechnicianPassword("UPTECH0008", techPass);
      const rlApp = createApp({
        config: rlConfig,
        store: rlStore,
        challengeMinAgeMs: 0,
        authLimit: 50, // High IP limit to isolate per-account limiter
        accountAuthLimit: 5,
      });
      const rlServer = rlApp.app.listen(0, "127.0.0.1");
      await new Promise((resolve) => rlServer.once("listening", resolve));
      const rlUrl = `http://127.0.0.1:${rlServer.address().port}`;

      try {
        // 5 failed attempts on admin (varying case/spaces) -> 6th returns 429
        for (let i = 0; i < 5; i++) {
          const r = await fetch(`${rlUrl}/api/auth/admin/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: i % 2 === 0 ? "admin" : " ADMIN ", password: `bad-${i}` }),
          });
          assert.equal(r.status, 401);
        }
        const adminBlocked = await fetch(`${rlUrl}/api/auth/admin/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "admin", password: adminPass }),
        });
        assert.equal(adminBlocked.status, 429, "Admin account should be rate-limited after 5 failed attempts");

        // Technician account limit normalizes phone formatting (+91 vs 10-digit)
        for (let i = 0; i < 5; i++) {
          const r = await fetch(`${rlUrl}/api/auth/technician/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              identifier: i % 2 === 0 ? "7052597047" : "+91 7052597047",
              password: `bad-tech-${i}`,
            }),
          });
          assert.equal(r.status, 401);
        }
        const techBlocked = await fetch(`${rlUrl}/api/auth/technician/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: "7052597047", password: techPass }),
        });
        assert.equal(techBlocked.status, 429, "Technician account should be rate-limited after 5 failed attempts");
      } finally {
        await new Promise((resolve) => rlServer.close(resolve));
        rlStore.close();
        await rm(rlDir, { recursive: true, force: true });
      }
    });

    await t.test("12. OTP enforces max 5 failed attempts and invalidates OTP on 5th failure", () => {
      const reset = store.generateTechnicianResetOtp("UPTECH0008");
      assert.ok(reset && reset.otp.length === 6);

      for (let i = 1; i <= 4; i++) {
        const fail = store.verifyTechnicianResetOtp("UPTECH0008", "000000", "ValidPass#2026!");
        assert.equal(fail.success, false);
        assert.match(fail.message, /incorrect verification code/i);
      }

      // 5th failed attempt invalidates the OTP
      const fifth = store.verifyTechnicianResetOtp("UPTECH0008", "000000", "ValidPass#2026!");
      assert.equal(fifth.success, false);
      assert.match(fifth.message, /invalidated/i);

      // Even the valid OTP is now rejected because it was invalidated
      const afterInvalidation = store.verifyTechnicianResetOtp(
        "UPTECH0008",
        reset.otp,
        "ValidPass#2026!",
      );
      assert.equal(afterInvalidation.success, false);
      assert.match(afterInvalidation.message, /no active password reset/i);
    });

    await t.test("13. OTP enforces single-use and expiry", () => {
      // Single-use check
      const reset = store.generateTechnicianResetOtp("UPTECH0008");
      assert.ok(reset);
      const firstUse = store.verifyTechnicianResetOtp("UPTECH0008", reset.otp, "SingleUse#2026!");
      assert.equal(firstUse.success, true);

      const secondUse = store.verifyTechnicianResetOtp("UPTECH0008", reset.otp, "AnotherPass#2026!");
      assert.equal(secondUse.success, false, "Consumed OTP must not be reusable");

      // Expiry check
      const reset2 = store.generateTechnicianResetOtp("UPTECH0008");
      assert.ok(reset2);
      store.db
        .prepare("UPDATE technicians SET temp_otp_expires = ? WHERE id = ?")
        .run(new Date(Date.now() - 1000).toISOString(), "UPTECH0008");
      const expiredRes = store.verifyTechnicianResetOtp("UPTECH0008", reset2.otp, "ExpiredPass#2026!");
      assert.equal(expiredRes.success, false);
      assert.match(expiredRes.message, /expired/i);

      // Expired OTP should be scrubbed from DB
      const afterExpired = store.verifyTechnicianResetOtp("UPTECH0008", reset2.otp, "ExpiredPass#2026!");
      assert.equal(afterExpired.success, false);
      assert.match(afterExpired.message, /no active password reset/i);
    });

    await t.test("14. _devOtp is NOT exposed when allowDevOtp is false even if production=false", async () => {
      const resetRes = await postJson("/api/auth/technician/request-reset", {
        identifier: "UPTECH0008",
      });
      assert.equal(resetRes.status, 200);
      assert.equal(resetRes.data._devOtp, undefined, "_devOtp must not be returned without explicit allowDevOtp");
      assert.equal(resetRes.data.hint, undefined, "Phone hint must not be returned without explicit allowDevOtp");
    });

    await t.test("15. TRUST_PROXY_HOPS rejects invalid values and ignores spoofed X-Forwarded-For when disabled", async () => {
      const origTrust = process.env.TRUST_PROXY_HOPS;
      try {
        process.env.TRUST_PROXY_HOPS = "true";
        assert.throws(() => getConfig(), /TRUST_PROXY_HOPS/);
        process.env.TRUST_PROXY_HOPS = "6";
        assert.throws(() => getConfig(), /TRUST_PROXY_HOPS/);
        process.env.TRUST_PROXY_HOPS = "-1";
        assert.throws(() => getConfig(), /TRUST_PROXY_HOPS/);
        process.env.TRUST_PROXY_HOPS = "   ";
        assert.equal(getConfig().trustProxy, false);
      } finally {
        if (origTrust === undefined) delete process.env.TRUST_PROXY_HOPS;
        else process.env.TRUST_PROXY_HOPS = origTrust;
      }

      // Spoofing X-Forwarded-For must NOT bypass IP-based authLimiter when trustProxy=false
      const spoofingBlocked = await postJson(
        "/api/auth/admin/login",
        { username: "other-admin", password: "wrong" },
        { "X-Forwarded-For": "203.0.113.99" },
      );
      assert.equal(spoofingBlocked.status, 429, "Spoofed X-Forwarded-For must not bypass IP limiter");
    });

    // =========================================================================
    // 8. PHASE 2B: STRICT ROLE AUTHZ, ZOD VALIDATION & DEACTIVATION REVOCATION
    // =========================================================================
    await t.test("16. Strict role authorization blocks admin on technician routes and cross-tech access", async () => {
      const p2bDir = await mkdtemp(join(tmpdir(), "cp-p2b-"));
      const p2bConfig = getConfig({
        dataDir: p2bDir,
        encryptionKey: "e".repeat(64),
        production: false,
        siteUrl: "http://localhost:3000",
        allowedOrigins: [],
        adminBootstrapPassword: adminPass,
      });
      const p2bStore = createStore(p2bConfig);
      p2bStore.setTechnicianPassword("UPTECH0008", techPass);
      p2bStore.setTechnicianPassword("UPTECH0009", "OtherTech#2026!");
      const p2bApp = createApp({
        config: p2bConfig,
        store: p2bStore,
        challengeMinAgeMs: 0,
        authLimit: 50,
        accountAuthLimit: 50,
      });
      const p2bServer = p2bApp.app.listen(0, "127.0.0.1");
      await new Promise((resolve) => p2bServer.once("listening", resolve));
      const p2bUrl = `http://127.0.0.1:${p2bServer.address().port}`;

      const reqJson = async (method, path, body, token) => {
        const res = await fetch(`${p2bUrl}${path}`, {
          method,
          headers: {
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        return { status: res.status, data: await res.json().catch(() => null) };
      };

      try {
        const admLogin = await reqJson("POST", "/api/auth/admin/login", {
          username: "admin",
          password: adminPass,
        });
        assert.equal(admLogin.status, 200);
        const admToken = admLogin.data.token;

        const t8Login = await reqJson("POST", "/api/auth/technician/login", {
          identifier: "UPTECH0008",
          password: techPass,
        });
        assert.equal(t8Login.status, 200);
        const t8Token = t8Login.data.token;

        const t9Login = await reqJson("POST", "/api/auth/technician/login", {
          identifier: "UPTECH0009",
          password: "OtherTech#2026!",
        });
        assert.equal(t9Login.status, 200);
        const t9Token = t9Login.data.token;

        const t8Jobs = p2bStore.getTechnicianJobs("UPTECH0008");
        assert.ok(t8Jobs.length >= 1, "UPTECH0008 should have seeded job");
        const targetJobId = t8Jobs[0].id;

        // 1. Admin denied on technician-only routes (403)
        assert.equal((await reqJson("GET", "/api/technician/profile", undefined, admToken)).status, 403);
        assert.equal((await reqJson("PUT", "/api/technician/profile", { availability: "Busy" }, admToken)).status, 403);
        assert.equal((await reqJson("GET", "/api/technician/jobs", undefined, admToken)).status, 403);
        assert.equal((await reqJson("GET", `/api/technician/jobs/${targetJobId}`, undefined, admToken)).status, 403);
        assert.equal(
          (await reqJson("POST", `/api/technician/jobs/${targetJobId}/action`, { action: "accept" }, admToken)).status,
          403,
        );

        // 2. Technician denied on admin-only routes (403)
        assert.equal((await reqJson("GET", "/api/admin/stats", undefined, t8Token)).status, 403);
        assert.equal(
          (await reqJson("PUT", "/api/admin/technicians/UPTECH0008", { notes: "hack" }, t8Token)).status,
          403,
        );
        assert.equal(
          (await reqJson("PUT", `/api/admin/service-jobs/${targetJobId}`, { priority: "Emergency" }, t8Token)).status,
          403,
        );

        // 3. Cross-technician access denied (UPTECH0009 cannot view or mutate UPTECH0008's job)
        assert.equal((await reqJson("GET", `/api/technician/jobs/${targetJobId}`, undefined, t9Token)).status, 404);
        assert.equal(
          (await reqJson("POST", `/api/technician/jobs/${targetJobId}/action`, { action: "accept" }, t9Token)).status,
          404,
        );

        // 4. Zod input validation on PUT /api/admin/technicians/:id
        assert.equal(
          (await reqJson("PUT", "/api/admin/technicians/bad$id!", { notes: "x" }, admToken)).status,
          422,
        );
        assert.equal(
          (await reqJson("PUT", "/api/admin/technicians/UPTECH0008", {}, admToken)).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "PUT",
              "/api/admin/technicians/UPTECH0008",
              { availability: "Available", password_hash: "injected" },
              admToken,
            )
          ).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "PUT",
              "/api/admin/technicians/UPTECH0008",
              { availability: "InvalidStatus" },
              admToken,
            )
          ).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "PUT",
              "/api/admin/technicians/UPTECH0008",
              { availability: "Busy" },
              admToken,
            )
          ).status,
          200,
        );

        // 5. Zod input validation on PUT /api/admin/service-jobs/:id
        assert.equal(
          (await reqJson("PUT", "/api/admin/service-jobs/bad$id!", { priority: "Urgent" }, admToken)).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "PUT",
              `/api/admin/service-jobs/${targetJobId}`,
              { customer_name: "Tampered" },
              admToken,
            )
          ).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "PUT",
              `/api/admin/service-jobs/${targetJobId}`,
              { assigned_tech_id: "UPTECH9999" },
              admToken,
            )
          ).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "PUT",
              `/api/admin/service-jobs/${targetJobId}`,
              { priority: "Urgent", admin_notes: "Verified priority" },
              admToken,
            )
          ).status,
          200,
        );

        // 6. Zod input validation on POST /api/technician/jobs/:id/action
        assert.equal(
          (await reqJson("POST", "/api/technician/jobs/bad$id!/action", { action: "accept" }, t8Token)).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "POST",
              `/api/technician/jobs/${targetJobId}/action`,
              { action: "accept", extraField: true },
              t8Token,
            )
          ).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "POST",
              `/api/technician/jobs/${targetJobId}/action`,
              { action: "update_status" },
              t8Token,
            )
          ).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "POST",
              `/api/technician/jobs/${targetJobId}/action`,
              { action: "accept", job_status: "Completed" },
              t8Token,
            )
          ).status,
          422,
        );
        assert.equal(
          (
            await reqJson(
              "POST",
              `/api/technician/jobs/${targetJobId}/action`,
              { action: "accept", remarks: "On the way" },
              t8Token,
            )
          ).status,
          200,
        );

        // 7. Immediate token revocation on deactivation & non-restoration on reactivation
        assert.equal((await reqJson("GET", "/api/technician/profile", undefined, t8Token)).status, 200);

        const deactivateRes = await reqJson(
          "PUT",
          "/api/admin/technicians/UPTECH0008",
          { active_status: "Inactive" },
          admToken,
        );
        assert.equal(deactivateRes.status, 200);

        // Existing token is immediately rejected while inactive
        assert.equal((await reqJson("GET", "/api/technician/profile", undefined, t8Token)).status, 401);
        assert.equal((await reqJson("GET", "/api/technician/jobs", undefined, t8Token)).status, 401);

        // Reactivate technician
        const reactivateRes = await reqJson(
          "PUT",
          "/api/admin/technicians/UPTECH0008",
          { active_status: "Active" },
          admToken,
        );
        assert.equal(reactivateRes.status, 200);

        // Old token MUST remain revoked even after reactivation
        assert.equal((await reqJson("GET", "/api/technician/profile", undefined, t8Token)).status, 401);

        // Fresh login succeeds and new token works
        const freshLogin = await reqJson("POST", "/api/auth/technician/login", {
          identifier: "UPTECH0008",
          password: techPass,
        });
        assert.equal(freshLogin.status, 200);
        assert.equal(
          (await reqJson("GET", "/api/technician/profile", undefined, freshLogin.data.token)).status,
          200,
        );
      } finally {
        await new Promise((resolve) => p2bServer.close(resolve));
        p2bStore.close();
        await rm(p2bDir, { recursive: true, force: true });
      }
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

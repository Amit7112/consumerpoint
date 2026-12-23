import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.mjs";
import { createStore } from "../server/store.mjs";
import { getConfig } from "../server/config.mjs";
import { sendAdminEnquiryEmail } from "../server/email.mjs";

test("Admin Panel & Customer Enquiry Management: 8 Core Features Verification", async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), "cp-test-admin-"));
  const config = getConfig({
    dataDir,
    encryptionKey: "f".repeat(64),
    production: false,
    siteUrl: "",
    allowedOrigins: [],
    adminBootstrapPassword: "TestAdmin#2026!Secure",
  });
  const store = createStore(config);
  const { app, signToken } = createApp({ config, store, challengeMinAgeMs: 0 });

  try {
    // -------------------------------------------------------------------------
    // FEATURE 1: Secure Admin Login
    // -------------------------------------------------------------------------
    await t.test("Feature 1: Admin authentication and credentials", async () => {
      // 1. Valid admin credentials
      const validAdmin = store.authenticateAdmin("admin", "TestAdmin#2026!Secure");
      assert.ok(validAdmin, "Admin should authenticate with valid password");
      assert.equal(validAdmin.username, "admin");
      assert.equal(validAdmin.role, "admin");

      // 2. Invalid password must be rejected
      const invalidPass = store.authenticateAdmin("admin", "WrongPassword123!");
      assert.equal(invalidPass, null, "Invalid password must return null");

      // 3. Unknown username must be rejected
      const unknownUser = store.authenticateAdmin("nonexistent", "TestAdmin#2026!Secure");
      assert.equal(unknownUser, null, "Unknown username must return null");
    });

    // -------------------------------------------------------------------------
    // FEATURE 2: Automatic Enquiry Storage
    // -------------------------------------------------------------------------
    await t.test("Feature 2: Save customer enquiries in database with timestamp", () => {
      const enquiryData = {
        name: "Rahul Verma",
        phone: "9876543210",
        email: "rahul.verma@example.com",
        city: "Jaunpur",
        pin: "222001",
        category: "Air Conditioners",
        message: "AC cooling coil leakage inspection required.",
        consent: true,
      };

      const ref = store.save("service", enquiryData, "token-hash-test-1");
      assert.ok(ref.startsWith("CP-"), "Should return a CP- reference");

      const enquiries = store.listEnquiries();
      const saved = enquiries.find((e) => e.id === ref);
      assert.ok(saved, "Enquiry must be retrieved from database");
      assert.equal(saved.name, "Rahul Verma");
      assert.equal(saved.phone, "9876543210");
      assert.equal(saved.email, "rahul.verma@example.com");
      assert.equal(saved.status, "Pending", "Default status must be Pending");
      assert.ok(saved.createdAt, "Must have createdAt timestamp");
    });

    // -------------------------------------------------------------------------
    // FEATURE 3: Automatic Feedback Storage
    // -------------------------------------------------------------------------
    await t.test("Feature 3: Save customer feedback in database", () => {
      const fb = store.saveFeedback({
        name: "Pooja Mishra",
        service: "Washing Machines",
        rating: 5,
        comment: "Excellent service on time!",
        verified: true,
      });

      assert.ok(fb.id.startsWith("FB-"), "Should return an FB- reference");
      const list = store.getFeedbackListAll();
      const saved = list.find((item) => item.id === fb.id);
      assert.ok(saved, "Review must be found in feedback list");
      assert.equal(saved.name, "Pooja Mishra");
      assert.equal(saved.rating, 5);
      assert.equal(saved.comment, "Excellent service on time!");
    });

    // -------------------------------------------------------------------------
    // FEATURE 4: Customer Contact Details
    // -------------------------------------------------------------------------
    await t.test("Feature 4: Formatted customer details available", () => {
      const ref = store.save(
        "amc",
        {
          name: "Suresh Gupta",
          phone: "9123456789",
          email: "suresh@example.com",
          city: "Prayagraj",
          pin: "211001",
          address: "12 Civil Lines",
          message: "Enrolling for annual home appliance maintenance.",
          consent: true,
        },
        "token-hash-test-2",
      );

      const item = store.listEnquiries().find((e) => e.id === ref);
      assert.ok(item);
      assert.equal(item.name, "Suresh Gupta");
      assert.equal(item.phone, "9123456789");
      assert.equal(item.email, "suresh@example.com");
      assert.equal(item.pincode, "211001");
      assert.equal(item.city, "Prayagraj");
      assert.equal(item.address, "12 Civil Lines");
      assert.equal(item.message, "Enrolling for annual home appliance maintenance.");
    });

    // -------------------------------------------------------------------------
    // FEATURE 5: Enquiry Status Management
    // -------------------------------------------------------------------------
    await t.test("Feature 5: Update status: Pending -> In Progress -> Completed", () => {
      const ref = store.save(
        "contact",
        {
          name: "Anita Roy",
          phone: "9988776655",
          message: "Inquiry about commercial partnership.",
          consent: true,
        },
        "token-hash-test-3",
      );

      // Verify initial status
      let item = store.listEnquiries().find((e) => e.id === ref);
      assert.equal(item.status, "Pending");

      // Update to In Progress
      const ok1 = store.updateEnquiryStatus(ref, "In Progress");
      assert.equal(ok1, true);
      item = store.listEnquiries().find((e) => e.id === ref);
      assert.equal(item.status, "In Progress");

      // Update to Completed
      const ok2 = store.updateEnquiryStatus(ref, "Completed");
      assert.equal(ok2, true);
      item = store.listEnquiries().find((e) => e.id === ref);
      assert.equal(item.status, "Completed");

      // Reject invalid status
      const ok3 = store.updateEnquiryStatus(ref, "InvalidStatus");
      assert.equal(ok3, false);
    });

    await t.test("Feature 5b: Delete enquiry permanently from database", () => {
      const ref = store.save(
        "contact",
        { name: "Delete Test", phone: "9000000000", message: "To be deleted" },
        "token-hash-del",
      );
      assert.ok(store.listEnquiries().some((e) => e.id === ref));

      const deleted = store.remove(ref);
      assert.equal(deleted, 1, "Should remove 1 row from database");
      assert.ok(!store.listEnquiries().some((e) => e.id === ref));
    });

    // -------------------------------------------------------------------------
    // FEATURE 6: Search & Filter
    // -------------------------------------------------------------------------
    await t.test("Feature 6: Search and filter inquiries", () => {
      // Search by Name
      const byName = store.listEnquiries({ search: "Anita" });
      assert.ok(byName.length >= 1);
      assert.ok(byName.some((e) => e.name.includes("Anita")));

      // Search by Phone
      const byPhone = store.listEnquiries({ search: "9988776655" });
      assert.ok(byPhone.length >= 1);
      assert.ok(byPhone.some((e) => e.phone === "9988776655"));

      // Filter by Status
      const completed = store.listEnquiries({ status: "Completed" });
      assert.ok(completed.every((e) => e.status === "Completed"));

      // Filter by Service
      const acList = store.listEnquiries({ service: "Air Conditioners" });
      assert.ok(acList.every((e) => e.service.includes("Air Conditioners")));
    });

    // -------------------------------------------------------------------------
    // FEATURE 7: Export Records
    // -------------------------------------------------------------------------
    await t.test("Feature 7: Export all enquiries and feedback", () => {
      const allEnquiries = store.listEnquiries();
      assert.ok(allEnquiries.length >= 3);

      const allFeedback = store.getFeedbackListAll();
      assert.ok(allFeedback.length >= 1);

      // Verify fields present for export
      const enq = allEnquiries[0];
      assert.ok("id" in enq);
      assert.ok("name" in enq);
      assert.ok("phone" in enq);
      assert.ok("status" in enq);
      assert.ok("createdAt" in enq);

      const fb = allFeedback[0];
      assert.ok("id" in fb);
      assert.ok("name" in fb);
      assert.ok("rating" in fb);
      assert.ok("comment" in fb);
    });

    // -------------------------------------------------------------------------
    // FEATURE 8: Email Notification Integration
    // -------------------------------------------------------------------------
    await t.test("Feature 8: Email notification module executes safely without crashing", async () => {
      // Without RESEND_API_KEY set, it should log and return non-blocking result
      const result = await sendAdminEnquiryEmail({
        reference: "CP-TESTMAIL",
        kind: "service",
        name: "Test Customer",
        phone: "9810863934",
        email: "test@example.com",
        service: "Air Conditioners",
        message: "AC servicing test notification",
      });

      assert.equal(result.sent, false);
      assert.equal(result.reason, "RESEND_API_KEY_NOT_SET");
    });

    // -------------------------------------------------------------------------
    // FEATURE 9: Explicit Vertical Enquiry Persistence (Sales / Service / Installation)
    // -------------------------------------------------------------------------
    await t.test("Feature 9: Vertical enquiry submissions persist all new fields and vertical identifiers", async () => {
      const server = app.listen(0, "127.0.0.1");
      await new Promise((resolve) => server.once("listening", resolve));
      const baseUrl = `http://127.0.0.1:${server.address().port}`;

      const submitEnquiry = async (payload) => {
        const tokRes = await fetch(`${baseUrl}/api/form-token`);
        const { token } = await tokRes.json();
        const res = await fetch(`${baseUrl}/api/enquiries`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, token, website: "" }),
        });
        return { status: res.status, data: await res.json() };
      };

      try {
        // 1. Sales vertical (requires category, persists brandModel & vertical='sales')
        const badSales = await submitEnquiry({
          kind: "contact",
          vertical: "sales",
          data: {
            name: "Ankit Tiwari",
            phone: "9839011223",
            email: "",
            enquiryType: "Product Enquiry",
            category: "",
            brandModel: "Daikin 1.5T",
            message: "Looking for 1.5 Ton inverter AC for 160 sq ft room.",
            consent: true,
          },
        });
        assert.equal(badSales.status, 422, "Sales vertical without category must fail validation");

        const salesRes = await submitEnquiry({
          kind: "contact",
          vertical: "sales",
          data: {
            name: "Ankit Tiwari",
            phone: "9839011223",
            email: "",
            enquiryType: "Product Enquiry",
            category: "Air Conditioners",
            brandModel: "Daikin 1.5T Inverter",
            message: "Looking for 1.5 Ton inverter AC for 160 sq ft bedroom.",
            consent: true,
          },
        });
        assert.equal(salesRes.status, 201);
        assert.equal(salesRes.data.vertical, "sales");
        const salesStored = store.get(salesRes.data.reference);
        assert.equal(salesStored.vertical, "sales");
        assert.equal(salesStored.data.brandModel, "Daikin 1.5T Inverter");
        assert.equal(salesStored.data.category, "Air Conditioners");

        // 2. Service vertical (requires address, persists vertical='service')
        const badService = await submitEnquiry({
          kind: "service",
          vertical: "service",
          data: {
            name: "Meena Kumari",
            phone: "9839044556",
            email: "",
            city: "Prayagraj",
            pin: "211003",
            address: "",
            category: "Washing Machines",
            brandModel: "LG Front Load",
            message: "Drum not spinning during rinse cycle.",
            preferredDate: "",
            contactMethod: "Phone",
            consent: true,
          },
        });
        assert.equal(badService.status, 422, "Service vertical without address must fail validation");

        const serviceRes = await submitEnquiry({
          kind: "service",
          vertical: "service",
          data: {
            name: "Meena Kumari",
            phone: "9839044556",
            email: "",
            city: "Prayagraj",
            pin: "211003",
            address: "24/B Civil Lines, Near Hanuman Mandir",
            category: "Washing Machines",
            brandModel: "LG Front Load 7kg",
            message: "Drum not spinning during rinse cycle since yesterday.",
            preferredDate: "",
            contactMethod: "Phone",
            consent: true,
          },
        });
        assert.equal(serviceRes.status, 201);
        assert.equal(serviceRes.data.vertical, "service");
        const serviceStored = store.get(serviceRes.data.reference);
        assert.equal(serviceStored.vertical, "service");
        assert.equal(serviceStored.data.address, "24/B Civil Lines, Near Hanuman Mandir");

        // 3. Installation vertical (requires deliveryStatus & complete address, persists vertical='installation')
        const badInst = await submitEnquiry({
          kind: "service",
          vertical: "installation",
          data: {
            name: "Suresh Yadav",
            phone: "9839077889",
            email: "",
            city: "Jaunpur",
            pin: "222001",
            address: "House 12, Line Bazar",
            category: "Air Conditioners",
            brandModel: "Voltas 1.5T",
            message: "Second floor brick wall, 16A socket already installed.",
            preferredDate: "",
            contactMethod: "WhatsApp",
            consent: true,
          },
        });
        assert.equal(badInst.status, 422, "Installation vertical without deliveryStatus must fail validation");

        const instRes = await submitEnquiry({
          kind: "service",
          vertical: "installation",
          data: {
            name: "Suresh Yadav",
            phone: "9839077889",
            email: "",
            city: "Jaunpur",
            pin: "222001",
            address: "House 12, Line Bazar, Near Sadar Hospital",
            deliveryStatus: "Delivered",
            category: "Air Conditioners",
            brandModel: "Voltas 1.5T 5-Star",
            message: "Second floor brick wall, 16A socket already installed.",
            preferredDate: "",
            contactMethod: "WhatsApp",
            consent: true,
          },
        });
        assert.equal(instRes.status, 201);
        assert.equal(instRes.data.vertical, "installation");
        const instStored = store.get(instRes.data.reference);
        assert.equal(instStored.vertical, "installation");
        assert.equal(instStored.data.deliveryStatus, "Delivered");
        assert.equal(instStored.data.address, "House 12, Line Bazar, Near Sadar Hospital");

        // Verify listEnquiries exposes vertical and deliveryStatus
        const listed = store.listEnquiries();
        const listedInst = listed.find((e) => e.id === instRes.data.reference);
        assert.ok(listedInst);
        assert.equal(listedInst.vertical, "installation");
        assert.equal(listedInst.deliveryStatus, "Delivered");

        // 4. Admin Vertical Filtering, 5-Status Updates, Authorization & Per-Vertical CSV Exports
        const admLogin = await fetch(`${baseUrl}/api/auth/admin/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "admin", password: "TestAdmin#2026!Secure" }),
        });
        assert.equal(admLogin.status, 200);
        const { token: adminToken } = await admLogin.json();

        store.setTechnicianPassword("UPTECH0008", "TestTech#2026!Secure");
        const techLogin = await fetch(`${baseUrl}/api/auth/technician/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: "UPTECH0008", password: "TestTech#2026!Secure" }),
        });
        assert.equal(techLogin.status, 200);
        const { token: techToken } = await techLogin.json();

        // Authorization checks (401 unauthenticated, 403 technician token)
        assert.equal((await fetch(`${baseUrl}/api/admin/enquiries`)).status, 401);
        assert.equal(
          (
            await fetch(`${baseUrl}/api/admin/enquiries`, {
              headers: { Authorization: `Bearer ${techToken}` },
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await fetch(`${baseUrl}/api/admin/enquiries/${salesRes.data.reference}/status`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${techToken}`,
              },
              body: JSON.stringify({ status: "Completed" }),
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await fetch(`${baseUrl}/api/admin/export/enquiries?vertical=sales`, {
              headers: { Authorization: `Bearer ${techToken}` },
            })
          ).status,
          403,
        );

        // Vertical filtering via GET /api/admin/enquiries?vertical=...
        const salesFiltered = await (
          await fetch(`${baseUrl}/api/admin/enquiries?vertical=sales`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          })
        ).json();
        assert.ok(salesFiltered.items.some((e) => e.id === salesRes.data.reference));
        assert.ok(salesFiltered.items.every((e) => e.vertical === "sales"));

        const serviceFiltered = await (
          await fetch(`${baseUrl}/api/admin/enquiries?vertical=service`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          })
        ).json();
        assert.ok(serviceFiltered.items.some((e) => e.id === serviceRes.data.reference));
        assert.ok(serviceFiltered.items.every((e) => e.vertical === "service"));

        const instFiltered = await (
          await fetch(`${baseUrl}/api/admin/enquiries?vertical=installation`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          })
        ).json();
        assert.ok(instFiltered.items.some((e) => e.id === instRes.data.reference));
        assert.ok(instFiltered.items.every((e) => e.vertical === "installation"));

        const legacyFiltered = await (
          await fetch(`${baseUrl}/api/admin/enquiries?vertical=legacy`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          })
        ).json();
        assert.ok(legacyFiltered.items.every((e) => !e.vertical));
        assert.ok(legacyFiltered.items.length >= 1, "Legacy enquiries without vertical remain accessible");

        // Status updates across New, Pending, In Progress, Completed, Rejected
        for (const nextStatus of ["New", "Pending", "In Progress", "Completed", "Rejected"]) {
          const stRes = await fetch(`${baseUrl}/api/admin/enquiries/${salesRes.data.reference}/status`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ status: nextStatus }),
          });
          assert.equal(stRes.status, 200, `Status ${nextStatus} should succeed`);
          assert.equal(store.get(salesRes.data.reference).status, nextStatus);
        }

        // Invalid status rejected with 422
        const badStatus = await fetch(`${baseUrl}/api/admin/enquiries/${salesRes.data.reference}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ status: "BogusStatus" }),
        });
        assert.equal(badStatus.status, 422);

        // Per-vertical CSV exports
        const salesCsvRes = await fetch(`${baseUrl}/api/admin/export/enquiries?vertical=sales`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(salesCsvRes.status, 200);
        assert.match(salesCsvRes.headers.get("content-disposition"), /consumer-point-sales-enquiries\.csv/);
        const salesCsv = await salesCsvRes.text();
        assert.ok(salesCsv.includes(salesRes.data.reference));
        assert.ok(!salesCsv.includes(instRes.data.reference), "Sales CSV must exclude installation records");

        const instCsvRes = await fetch(`${baseUrl}/api/admin/export/enquiries?vertical=installation`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(instCsvRes.status, 200);
        assert.match(instCsvRes.headers.get("content-disposition"), /consumer-point-installation-enquiries\.csv/);
        const instCsv = await instCsvRes.text();
        assert.ok(instCsv.includes(instRes.data.reference));
        assert.ok(instCsv.includes("Delivered"));
        assert.ok(!instCsv.includes(salesRes.data.reference), "Installation CSV must exclude sales records");
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });
  } finally {
    store.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

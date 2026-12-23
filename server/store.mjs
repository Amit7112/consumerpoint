import Database from "better-sqlite3";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  chmodSync,
} from "node:fs";
import { join } from "node:path";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomInt,
  pbkdf2Sync,
  timingSafeEqual,
} from "node:crypto";

function hashPassword(password, salt = randomBytes(16).toString("hex"), iterations = 100000) {
  const hash = pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("hex");
  return `${iterations}:${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== "string" || !password || typeof password !== "string") {
    return false;
  }
  const parts = stored.split(":");
  if (parts.length === 3) {
    const [iterStr, salt, originalHash] = parts;
    const iterations = parseInt(iterStr, 10);
    if (!iterations || iterations < 1000 || !salt || !originalHash) return false;
    const testHash = pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("hex");
    if (testHash.length !== originalHash.length) return false;
    return timingSafeEqual(Buffer.from(testHash, "hex"), Buffer.from(originalHash, "hex"));
  }
  if (parts.length === 2) {
    // Backward compatibility for legacy pbkdf2 format: salt:hash (10,000 iterations)
    const [salt, originalHash] = parts;
    if (!salt || !originalHash) return false;
    const testHash = pbkdf2Sync(password, salt, 10000, 32, "sha256").toString("hex");
    if (testHash.length !== originalHash.length) return false;
    return timingSafeEqual(Buffer.from(testHash, "hex"), Buffer.from(originalHash, "hex"));
  }
  return false;
}

export function createStore(config) {
  mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  chmodSync(config.dataDir, 0o700);
  let key;
  if (config.encryptionKey) key = Buffer.from(config.encryptionKey, "hex");
  else {
    const keyPath = join(config.dataDir, ".encryption-key");
    if (!existsSync(keyPath))
      writeFileSync(keyPath, randomBytes(32).toString("hex"), {
        mode: 0o600,
        flag: "wx",
      });
    key = Buffer.from(readFileSync(keyPath, "utf8").trim(), "hex");
  }
  if (key.length !== 32)
    throw new Error(
      "The data encryption key is invalid. Do not replace a key for an existing database.",
    );
  const dbPath = join(config.dataDir, "enquiries.sqlite");
  const db = new Database(dbPath);
  chmodSync(dbPath, 0o600);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = FULL");
  db.pragma("secure_delete = ON");
  db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));

  const tableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='enquiries'")
    .get();
  if (
    tableRow &&
    (!tableRow.sql.includes("career") ||
      !tableRow.sql.includes("Pending") ||
      !tableRow.sql.includes("'Rejected'") ||
      !tableRow.sql.includes("'New'"))
  ) {
    const hasVerticalCol = db
      .pragma("table_info(enquiries)")
      .some((c) => c.name === "vertical");
    db.exec(`
      PRAGMA foreign_keys=off;
      BEGIN TRANSACTION;
      CREATE TABLE enquiries_new (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('contact', 'service', 'amc', 'partnership', 'career')),
        vertical TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('New', 'Pending', 'In Progress', 'Completed', 'Rejected', 'new', 'reviewing', 'closed')),
        ciphertext BLOB NOT NULL,
        iv BLOB NOT NULL,
        auth_tag BLOB NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        consent_version TEXT NOT NULL DEFAULT '2026-01'
      );
      INSERT INTO enquiries_new (id, created_at, kind, vertical, status, ciphertext, iv, auth_tag, token_hash, consent_version)
      SELECT
        id,
        created_at,
        kind,
        ${hasVerticalCol ? "vertical" : "''"},
        CASE
          WHEN status = 'new' THEN 'Pending'
          WHEN status = 'reviewing' THEN 'In Progress'
          WHEN status = 'closed' THEN 'Completed'
          ELSE status
        END,
        ciphertext,
        iv,
        auth_tag,
        token_hash,
        consent_version
      FROM enquiries;
      DROP TABLE enquiries;
      ALTER TABLE enquiries_new RENAME TO enquiries;
      CREATE INDEX IF NOT EXISTS enquiries_created_at ON enquiries(created_at);
      COMMIT;
      PRAGMA foreign_keys=on;
    `);
  }

  // Dynamic schema migrations for admin_users and technicians
  const adminCols = db.pragma("table_info(admin_users)").map((c) => c.name);
  if (!adminCols.includes("token_version")) {
    db.exec("ALTER TABLE admin_users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1");
  }

  const techCols = db.pragma("table_info(technicians)").map((c) => c.name);
  if (!techCols.includes("password_hash")) {
    db.exec("ALTER TABLE technicians ADD COLUMN password_hash TEXT");
  }
  if (!techCols.includes("token_version")) {
    db.exec("ALTER TABLE technicians ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1");
  }
  if (!techCols.includes("temp_otp_hash")) {
    db.exec("ALTER TABLE technicians ADD COLUMN temp_otp_hash TEXT");
  }
  if (!techCols.includes("temp_otp_expires")) {
    db.exec("ALTER TABLE technicians ADD COLUMN temp_otp_expires TEXT");
  }
  if (!techCols.includes("temp_otp_attempts")) {
    db.exec("ALTER TABLE technicians ADD COLUMN temp_otp_attempts INTEGER NOT NULL DEFAULT 0");
  }

  const enquiryCols = db.pragma("table_info(enquiries)").map((c) => c.name);
  if (!enquiryCols.includes("vertical")) {
    db.exec("ALTER TABLE enquiries ADD COLUMN vertical TEXT NOT NULL DEFAULT ''");
  }

  const insert = db.prepare(
    "INSERT INTO enquiries (id, created_at, kind, vertical, ciphertext, iv, auth_tag, token_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const purge = () =>
    db
      .prepare("DELETE FROM enquiries WHERE created_at < ?")
      .run(new Date(Date.now() - config.retentionDays * 86400000).toISOString())
      .changes;
  const decrypt = (row) => {
    const cipher = createDecipheriv("aes-256-gcm", key, row.iv);
    cipher.setAAD(Buffer.from(row.id));
    cipher.setAuthTag(row.auth_tag);
    let status = row.status;
    if (status === "new") status = "Pending";
    else if (status === "reviewing") status = "In Progress";
    else if (status === "closed") status = "Completed";

    return {
      id: row.id,
      createdAt: row.created_at,
      kind: row.kind,
      vertical: row.vertical || "",
      status,
      consentVersion: row.consent_version,
      data: JSON.parse(
        Buffer.concat([cipher.update(row.ciphertext), cipher.final()]).toString(
          "utf8",
        ),
      ),
    };
  };
  purge();

  // Feedback Seeds
  const feedbackCount = db
    .prepare("SELECT COUNT(*) as count FROM feedback")
    .get()?.count;
  if (!feedbackCount) {
    const seedReviews = [
      {
        id: "FB-SEEDA1",
        name: "Vikram Sharma",
        service: "Air Conditioners",
        rating: 5,
        comment:
          "Prompt AC servicing before summer peak. The technician arrived on time, thoroughly cleaned both indoor and outdoor units, checked gas pressure, and gave clear preventive advice.",
        createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      },
      {
        id: "FB-SEEDA2",
        name: "Sourav Singh",
        service: "Washing Machines",
        rating: 5,
        comment:
          "Repaired our front-load washing machine drum issue with genuine parts. The diagnosis was honest and transparent, unlike other repair providers we called previously.",
        createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
      },
      {
        id: "FB-SEEDA3",
        name: "Aditya Kumar",
        service: "AMC & Maintenance",
        rating: 5,
        comment:
          "Enrolled in the Comprehensive AMC for our home appliances. The scheduled maintenance visit was super smooth and thorough. Great value and peace of mind.",
        createdAt: new Date(Date.now() - 12 * 86400000).toISOString(),
      },
      {
        id: "FB-SEEDA4",
        name: "Manoj Prajapati",
        service: "Refrigerators",
        rating: 4,
        comment:
          "Technician fixed our double-door refrigerator's cooling coil problem within an hour. Professional behavior, wore shoe covers, and left the work area clean.",
        createdAt: new Date(Date.now() - 18 * 86400000).toISOString(),
      },
      {
        id: "FB-SEEDA5",
        name: "Vikram Patel",
        service: "Televisions",
        rating: 5,
        comment:
          "Professional wall-mounting and display calibration for our 65-inch television. Clean wire routing and proper bracket alignment. Very impressed with the care taken.",
        createdAt: new Date(Date.now() - 25 * 86400000).toISOString(),
      },
      {
        id: "FB-SEEDA6",
        name: "Meera Nair",
        service: "Water Purifiers",
        rating: 5,
        comment:
          "Quick membrane replacement and complete sanitization for our RO water purifier. Checked water TDS level before and after service. Courteous technician.",
        createdAt: new Date(Date.now() - 32 * 86400000).toISOString(),
      },
    ];

    const insertSeed = db.prepare(
      "INSERT INTO feedback (id, created_at, name, service, rating, comment, verified, status) VALUES (?, ?, ?, ?, ?, ?, 1, 'published')",
    );
    for (const r of seedReviews) {
      insertSeed.run(r.id, r.createdAt, r.name, r.service, r.rating, r.comment);
    }
  }

  // =========================================================================
  // SEED TECHNICIANS (From Excel: Consumer_Point_Technician_PIN_Mapping_System.xlsx)
  // =========================================================================
  const techCount = db.prepare("SELECT COUNT(*) as count FROM technicians").get()?.count;
  if (!techCount) {
    const genuineTechnicians = [
      {
        id: "UPTECH0001",
        name: "Mr. Vikas Upadhyay",
        phone: "7607865563",
        base_pincode: "226012",
        home_area: "Entire East & West UP",
        skills: "LED Lights, BLDC Fan, Fans & Electrical Appliances",
        service_type: "Repair, Installation, AMC",
        daily_capacity: 4,
        availability: "Available",
        active_status: "Active",
        notes: "Experienced electrical & lighting specialist",
      },
      {
        id: "UPTECH0002",
        name: "Mr. Rahul Upadhyay",
        phone: "9651369275",
        base_pincode: "226012",
        home_area: "Entire East & West UP",
        skills: "LED Lights, BLDC Fan, Fans & Electrical Appliances",
        service_type: "Repair, Installation, AMC",
        daily_capacity: 3,
        availability: "Available",
        active_status: "Active",
        notes: "Specialist in fan coil & lighting",
      },
      {
        id: "UPTECH0003",
        name: "Mr. Arjun Singh",
        phone: "7310584575",
        base_pincode: "212201",
        home_area: "Kaushambi / Bharwari (212201, 212202, 212203, 212205, 212206, 212207)",
        skills: "Home & Kitchen appliances, LED Lights, Refrigerators",
        service_type: "Repair, Installation, AMC",
        daily_capacity: 3,
        availability: "Available",
        active_status: "Active",
        notes: "Kaushambi rural & semi-urban coverage",
      },
      {
        id: "UPTECH0004",
        name: "Mr. Chanchal Pandey",
        phone: "6386565066",
        base_pincode: "212217",
        home_area: "Kaushambi & Sirathu (212215, 212216, 212217)",
        skills: "Home & Kitchen appliances, LED Lights, Air Conditioners",
        service_type: "Repair, Installation, AMC",
        daily_capacity: 6,
        availability: "Available",
        active_status: "Active",
        notes: "Heavy appliance specialist",
      },
      {
        id: "UPTECH0005",
        name: "Mr. Rajesh Maurya",
        phone: "8707217040",
        base_pincode: "211003",
        home_area: "Prayagraj Urban (211001, 211002, 211003, 211009, 211011, 211012, 211019)",
        skills: "Home & Kitchen appliances, LED Lights, Washing Machines, Air Conditioners",
        service_type: "Repair, Installation, AMC",
        daily_capacity: 7,
        availability: "Available",
        active_status: "Active",
        notes: "Central Prayagraj core lead technician",
      },
      {
        id: "UPTECH0006",
        name: "Mr. Sonu",
        phone: "8081345319",
        base_pincode: "274201",
        home_area: "East UP / Gorakhpur Zone (274201, 273001, 273002, 273003, 273008, 273014)",
        skills: "Home & Kitchen appliances, LED Lights",
        service_type: "Repair, Installation, AMC",
        daily_capacity: 7,
        availability: "Available",
        active_status: "Active",
        notes: "East UP upcountry specialist",
      },
      {
        id: "UPTECH0007",
        name: "Mr. Dhiraj Pathak",
        phone: "9810863934",
        base_pincode: "211008",
        home_area: "Prayagraj / Naini (211008)",
        skills: "LED Lights, BLDC Fan",
        service_type: "Repair, Installation, AMC",
        daily_capacity: 2,
        availability: "Available",
        active_status: "Active",
        notes: "Trans-Yamuna coverage",
      },
      {
        id: "UPTECH0008",
        name: "Mr. Abhishek Kaushal",
        phone: "7052597047",
        base_pincode: "222001",
        home_area: "Jaunpur Core & Surrounding",
        skills: "All home appliances & LED lights",
        service_type: "Repair, Installation, AMC",
        daily_capacity: 10,
        availability: "Available",
        active_status: "Active",
        notes: "Lead technician for Jaunpur City & surrounding",
      },
      {
        id: "UPTECH0009",
        name: "Mr. Nikhil Pandey",
        phone: "8382844564",
        base_pincode: "222002",
        home_area: "Shahganj & North Jaunpur",
        skills: "All home appliances & LED lights",
        service_type: "Repair, Installation, AMC",
        daily_capacity: 10,
        availability: "Available",
        active_status: "Active",
        notes: "Jaunpur North & Shahganj area",
      },
    ];

    const insertTech = db.prepare(`
      INSERT INTO technicians (
        id, name, phone, base_pincode, home_area, skills,
        service_type, daily_capacity, availability, active_status, notes,
        password_hash, token_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    const techBootstrap =
      typeof config.techBootstrapPassword === "string" && config.techBootstrapPassword.length >= 8
        ? config.techBootstrapPassword
        : process.env.TECH_BOOTSTRAP_PASSWORD && process.env.TECH_BOOTSTRAP_PASSWORD.length >= 8
          ? process.env.TECH_BOOTSTRAP_PASSWORD
          : null;

    for (const t of genuineTechnicians) {
      const initialHash = techBootstrap ? hashPassword(techBootstrap) : null;
      insertTech.run(
        t.id,
        t.name,
        t.phone,
        t.base_pincode,
        t.home_area,
        t.skills,
        t.service_type,
        t.daily_capacity,
        t.availability,
        t.active_status,
        t.notes,
        initialHash,
        1,
        now,
        now,
      );
    }
  }

  // Ensure all existing technicians have a valid token_version without assigning a shared default password.
  // Technicians with NULL/empty password_hash must be provisioned by an admin or via OTP reset before login.
  db.prepare(
    "UPDATE technicians SET token_version = 1 WHERE token_version IS NULL",
  ).run();

  // =========================================================================
  // SEED PIN MAPPINGS
  // =========================================================================
  const pinCount = db.prepare("SELECT COUNT(*) as count FROM pin_mappings").get()?.count;
  if (!pinCount) {
    let rawLocations = [];
    try {
      rawLocations = JSON.parse(readFileSync(config.pincodesFile, "utf8"));
    } catch {
      rawLocations = [];
    }

    // Group locations by PIN
    const pinMap = new Map();
    for (const loc of rawLocations) {
      if (!pinMap.has(loc.pincode)) {
        pinMap.set(loc.pincode, {
          pincode: loc.pincode,
          district: loc.district || "Jaunpur",
          locality: loc.officeName || loc.taluk || "Local Area",
        });
      }
    }

    // Also ensure Prayagraj & Kaushambi core PINs are present
    const extraPins = [
      { pincode: "211001", district: "Prayagraj", locality: "Prayagraj H.O" },
      { pincode: "211002", district: "Prayagraj", locality: "Kutchery S.O" },
      { pincode: "211003", district: "Prayagraj", locality: "Civil Lines S.O" },
      { pincode: "211008", district: "Prayagraj", locality: "Naini S.O" },
      { pincode: "211009", district: "Prayagraj", locality: "Subedarganj S.O" },
      { pincode: "211011", district: "Prayagraj", locality: "Dhoomanganj S.O" },
      { pincode: "211012", district: "Prayagraj", locality: "Rajrooppur S.O" },
      { pincode: "211019", district: "Prayagraj", locality: "Jhalwa S.O" },
      { pincode: "212201", district: "Kaushambi", locality: "Bharwari S.O" },
      { pincode: "212202", district: "Kaushambi", locality: "Manjhanpur S.O" },
      { pincode: "212203", district: "Kaushambi", locality: "Chail S.O" },
      { pincode: "212205", district: "Kaushambi", locality: "Karari S.O" },
      { pincode: "212206", district: "Kaushambi", locality: "Sarai Akil S.O" },
      { pincode: "212207", district: "Kaushambi", locality: "Muratganj S.O" },
      { pincode: "212215", district: "Kaushambi", locality: "Ajhuwa S.O" },
      { pincode: "212216", district: "Kaushambi", locality: "Saini S.O" },
      { pincode: "212217", district: "Kaushambi", locality: "Sirathu S.O" },
      { pincode: "274201", district: "Deoria", locality: "Deoria Core" },
    ];

    for (const ep of extraPins) {
      if (!pinMap.has(ep.pincode)) {
        pinMap.set(ep.pincode, ep);
      }
    }

    const insertPin = db.prepare(`
      INSERT INTO pin_mappings (
        id, pincode, district, locality, appliance_category,
        primary_tech_id, backup_tech_id, zone, coverage_status, travel_notes,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    let idx = 1;
    for (const [pincode, info] of pinMap.entries()) {
      let primaryTech = "UPTECH0008";
      let backupTech = "UPTECH0009";
      let zone = "East UP";

      if (info.district.toLowerCase().includes("kaushambi") || pincode.startsWith("2122")) {
        if (["212215", "212216", "212217"].includes(pincode)) {
          primaryTech = "UPTECH0004";
          backupTech = "UPTECH0003";
        } else {
          primaryTech = "UPTECH0003";
          backupTech = "UPTECH0004";
        }
        zone = "Kaushambi Zone";
      } else if (info.district.toLowerCase().includes("prayagraj") || pincode.startsWith("211")) {
        if (pincode === "211008") {
          primaryTech = "UPTECH0007";
          backupTech = "UPTECH0005";
        } else {
          primaryTech = "UPTECH0005";
          backupTech = "UPTECH0007";
        }
        zone = "Prayagraj Central";
      } else if (pincode.startsWith("274") || pincode.startsWith("273")) {
        primaryTech = "UPTECH0006";
        backupTech = "UPTECH0001";
        zone = "Gorakhpur Zone";
      } else if (pincode === "222002" || pincode === "222139") {
        primaryTech = "UPTECH0009";
        backupTech = "UPTECH0008";
        zone = "Jaunpur North";
      }

      const mapId = `MAP-${String(idx).padStart(4, "0")}`;
      insertPin.run(
        mapId,
        pincode,
        info.district,
        info.locality,
        "All Appliances",
        primaryTech,
        backupTech,
        zone,
        "Active",
        "Standard field transit zone",
        now,
        now,
      );
      idx++;
    }
  }

  // =========================================================================
  // SEED ADMIN USERS (Only when explicit bootstrap password is configured)
  // =========================================================================
  const adminCount = db.prepare("SELECT COUNT(*) as count FROM admin_users").get()?.count;
  if (!adminCount) {
    const bootstrapAdminPassword =
      typeof config.adminBootstrapPassword === "string" && config.adminBootstrapPassword.length >= 8
        ? config.adminBootstrapPassword
        : process.env.ADMIN_BOOTSTRAP_PASSWORD && process.env.ADMIN_BOOTSTRAP_PASSWORD.length >= 8
          ? process.env.ADMIN_BOOTSTRAP_PASSWORD
          : null;

    if (bootstrapAdminPassword) {
      const insertAdmin = db.prepare(`
        INSERT INTO admin_users (id, username, password_hash, name, role, token_version, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      insertAdmin.run(
        "ADM-001",
        "admin",
        hashPassword(bootstrapAdminPassword),
        "Consumer Point Lead Administrator",
        "admin",
        1,
        new Date().toISOString(),
      );
    }
  }

  // Ensure all existing admin records have valid PBKDF2 hash and token_version (never fall back to hardcoded passwords)
  const allAdmins = db
    .prepare("SELECT id, username, password_hash, token_version FROM admin_users")
    .all();
  for (const adm of allAdmins) {
    let needsUpdate = false;
    let newHash = adm.password_hash;
    let newVersion = adm.token_version || 1;
    if (adm.password_hash && !adm.password_hash.includes(":")) {
      newHash = hashPassword(adm.password_hash);
      needsUpdate = true;
    } else if (!adm.password_hash) {
      newHash = "";
      needsUpdate = true;
    }
    if (!adm.token_version) {
      newVersion = 1;
      needsUpdate = true;
    }
    if (needsUpdate) {
      db.prepare(
        "UPDATE admin_users SET password_hash = ?, token_version = ? WHERE id = ?",
      ).run(newHash, newVersion, adm.id);
    }
  }

  // =========================================================================
  // SEED SAMPLE SERVICE JOBS
  // =========================================================================
  const jobsCount = db.prepare("SELECT COUNT(*) as count FROM service_jobs").get()?.count;
  if (!jobsCount) {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);

    const sampleJobs = [
      {
        id: "JOB-2026-001",
        job_date: today,
        created_at: new Date(Date.now() - 3600000).toISOString(),
        customer_name: "Amitabh Srivastava",
        customer_phone: "9839012345",
        customer_email: "amitabh.sriv@gmail.com",
        customer_pincode: "222001",
        district: "Jaunpur",
        locality: "Line Bazar, Jaunpur",
        address: "House 45, Near Sadar Hospital",
        appliance_category: "Air Conditioners",
        service_type: "Repair",
        problem_description: "Split AC cooling not working, indoor unit blower running normally.",
        priority: "Urgent",
        primary_tech_id: "UPTECH0008",
        backup_tech_id: "UPTECH0009",
        assigned_tech_id: "UPTECH0008",
        assignment_status: "Auto Assigned (Primary)",
        job_status: "Assigned",
        completion_date: null,
        customer_rating: null,
        technician_remarks: "Customer contacted. Scheduled for afternoon visit at 3:00 PM.",
        admin_notes: "Auto-allocated upon enquiry submission.",
      },
      {
        id: "JOB-2026-002",
        job_date: today,
        created_at: new Date(Date.now() - 7200000).toISOString(),
        customer_name: "Rameshwar Prasad",
        customer_phone: "9450123456",
        customer_email: "",
        customer_pincode: "211003",
        district: "Prayagraj",
        locality: "Civil Lines, Prayagraj",
        address: "Flat 204, Ganga View Apartments",
        appliance_category: "Washing Machines",
        service_type: "Repair",
        problem_description: "Front load washing machine spin cycle vibration and excessive sound.",
        priority: "Normal",
        primary_tech_id: "UPTECH0005",
        backup_tech_id: "UPTECH0007",
        assigned_tech_id: "UPTECH0005",
        assignment_status: "Auto Assigned (Primary)",
        job_status: "In Progress",
        completion_date: null,
        customer_rating: null,
        technician_remarks: "Inspection completed. Drum suspension spring replacement underway.",
        admin_notes: "Customer confirmed genuine parts warranty.",
      },
      {
        id: "JOB-2026-003",
        job_date: yesterday,
        created_at: new Date(Date.now() - 86400000).toISOString(),
        customer_name: "Suresh Chandra Gupta",
        customer_phone: "9792034567",
        customer_email: "scgupta@rediffmail.com",
        customer_pincode: "212217",
        district: "Kaushambi",
        locality: "Sirathu Bazaar",
        address: "Ward 3, Main Market",
        appliance_category: "Refrigerators",
        service_type: "Repair",
        problem_description: "Double door frost-free refrigerator defrost heater not turning off.",
        priority: "Normal",
        primary_tech_id: "UPTECH0004",
        backup_tech_id: "UPTECH0003",
        assigned_tech_id: "UPTECH0004",
        assignment_status: "Auto Assigned (Primary)",
        job_status: "Completed",
        completion_date: today,
        customer_rating: 5,
        technician_remarks: "Defrost thermostat and bimetal fuse replaced. Tested 4 hours, cooling steady.",
        admin_notes: "Payment received in cash. Satisfied customer.",
      },
      {
        id: "JOB-2026-004",
        job_date: today,
        created_at: new Date(Date.now() - 1800000).toISOString(),
        customer_name: "Pooja Mishra",
        customer_phone: "9125012388",
        customer_email: "pooja.mishra88@gmail.com",
        customer_pincode: "222002",
        district: "Jaunpur",
        locality: "Shahganj Purani Bazar",
        address: "Near Post Office, Shahganj",
        appliance_category: "LED Lights, BLDC Fan",
        service_type: "Installation",
        problem_description: "Installation of 4 BLDC ceiling fans with remote configuration.",
        priority: "Normal",
        primary_tech_id: "UPTECH0009",
        backup_tech_id: "UPTECH0008",
        assigned_tech_id: "UPTECH0009",
        assignment_status: "Auto Assigned (Primary)",
        job_status: "Pending",
        completion_date: null,
        customer_rating: null,
        technician_remarks: "",
        admin_notes: "Awaiting technician acceptance.",
      },
      {
        id: "JOB-2026-005",
        job_date: twoDaysAgo,
        created_at: new Date(Date.now() - 172800000).toISOString(),
        customer_name: "Mohan Lal Yadav",
        customer_phone: "9838099112",
        customer_email: "",
        customer_pincode: "226012",
        district: "Lucknow",
        locality: "Alambagh",
        address: "Shop 12, Transport Nagar Road",
        appliance_category: "LED Lights",
        service_type: "AMC",
        problem_description: "Commercial lighting circuit check and replacement of ballast drivers.",
        priority: "Normal",
        primary_tech_id: "UPTECH0001",
        backup_tech_id: "UPTECH0002",
        assigned_tech_id: "UPTECH0001",
        assignment_status: "Auto Assigned (Primary)",
        job_status: "Completed",
        completion_date: yesterday,
        customer_rating: 5,
        technician_remarks: "Commercial AMC routine inspection concluded.",
        admin_notes: "Signed AMC voucher archived.",
      },
      {
        id: "JOB-2026-006",
        job_date: today,
        created_at: new Date().toISOString(),
        customer_name: "Harishankar Tiwari",
        customer_phone: "9415088221",
        customer_email: "tiwari.hari@gmail.com",
        customer_pincode: "230001",
        district: "Pratapgarh",
        locality: "Pratapgarh Town",
        address: "Civil Lines, Pratapgarh",
        appliance_category: "Air Conditioners",
        service_type: "Repair",
        problem_description: "Central AC inverter board failure, PCB repair required.",
        priority: "Urgent",
        primary_tech_id: null,
        backup_tech_id: null,
        assigned_tech_id: null,
        assignment_status: "Manual Assignment Required",
        job_status: "Manual Assignment Required",
        completion_date: null,
        customer_rating: null,
        technician_remarks: "",
        admin_notes: "Outside standard automated routing perimeter. Admin needs to assign specialist.",
      },
    ];

    const insertJob = db.prepare(`
      INSERT INTO service_jobs (
        id, job_date, created_at, customer_name, customer_phone, customer_email,
        customer_pincode, district, locality, address, appliance_category,
        service_type, problem_description, priority, primary_tech_id,
        backup_tech_id, assigned_tech_id, assignment_status, job_status,
        completion_date, customer_rating, technician_remarks, admin_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertHistory = db.prepare(`
      INSERT INTO job_status_history (job_id, changed_by, old_status, new_status, notes, timestamp)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (const j of sampleJobs) {
      insertJob.run(
        j.id,
        j.job_date,
        j.created_at,
        j.customer_name,
        j.customer_phone,
        j.customer_email,
        j.customer_pincode,
        j.district,
        j.locality,
        j.address,
        j.appliance_category,
        j.service_type,
        j.problem_description,
        j.priority,
        j.primary_tech_id,
        j.backup_tech_id,
        j.assigned_tech_id,
        j.assignment_status,
        j.job_status,
        j.completion_date,
        j.customer_rating,
        j.technician_remarks,
        j.admin_notes,
      );

      insertHistory.run(
        j.id,
        "System Allocation",
        "New",
        j.job_status,
        `Initial record created: ${j.assignment_status}`,
        j.created_at,
      );
    }
  }

  return {
    key,
    db,
    purge,

    // =======================================================================
    // ENQUIRIES (Original Form Submissions)
    // =======================================================================
    save(kind, data, tokenHash, vertical = "") {
      const id = `CP-${randomBytes(6).toString("hex").toUpperCase()}`;
      const resolvedVertical =
        typeof vertical === "string" && vertical
          ? vertical
          : typeof data?.vertical === "string"
            ? data.vertical
            : "";
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(id));
      const encrypted = Buffer.concat([
        cipher.update(JSON.stringify(data), "utf8"),
        cipher.final(),
      ]);
      insert.run(
        id,
        new Date().toISOString(),
        kind,
        resolvedVertical,
        encrypted,
        iv,
        cipher.getAuthTag(),
        tokenHash,
      );
      return id;
    },
    hasToken(hash) {
      return Boolean(
        db.prepare("SELECT 1 FROM enquiries WHERE token_hash = ?").get(hash),
      );
    },
    list() {
      purge();
      return db
        .prepare(
          "SELECT id, created_at, kind, status FROM enquiries ORDER BY created_at DESC",
        )
        .all();
    },
    listEnquiries({ search, status, service, vertical, date } = {}) {
      purge();
      const rows = db
        .prepare("SELECT * FROM enquiries ORDER BY created_at DESC")
        .all();
      let decrypted = rows.map(decrypt);

      let results = decrypted.map((item) => {
        const d = item.data || {};
        const itemVertical = item.vertical || d.vertical || "";
        const serviceName =
          d.category ||
          d.service ||
          (itemVertical === "sales"
            ? "Sales Enquiry"
            : itemVertical === "installation"
              ? "Installation Request"
              : item.kind === "contact"
                ? "General Enquiry"
                : item.kind === "amc"
                  ? "AMC Maintenance"
                  : item.kind === "partnership"
                    ? "Brand Partnership"
                    : item.kind === "career"
                      ? "Technician Application"
                      : "Service / Repair");

        return {
          id: item.id,
          createdAt: item.createdAt,
          kind: item.kind,
          vertical: itemVertical,
          status: item.status, // New | Pending | In Progress | Completed | Rejected
          name: d.name || d.fullName || "Customer",
          phone: d.phone || d.mobile || "",
          email: d.email || "",
          service: serviceName,
          brandModel: d.brandModel || "",
          deliveryStatus: d.deliveryStatus || "",
          message: d.message || d.details || "",
          pincode: d.pin || d.pincode || "",
          city: d.city || d.location || "",
          address: d.address || "",
          contactMethod: d.contactMethod || "",
          preferredDate: d.preferredDate || "",
        };
      });

      if (vertical && vertical !== "all") {
        const v = String(vertical).trim().toLowerCase();
        if (v === "legacy") {
          results = results.filter((r) => !r.vertical);
        } else {
          results = results.filter((r) => r.vertical.toLowerCase() === v);
        }
      }

      if (search && typeof search === "string" && search.trim()) {
        const q = search.trim().toLowerCase();
        results = results.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.phone.replace(/\D/g, "").includes(q.replace(/\D/g, "")) ||
            r.id.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q) ||
            r.service.toLowerCase().includes(q) ||
            r.pincode.includes(q),
        );
      }

      if (status && status !== "all") {
        results = results.filter(
          (r) => r.status.toLowerCase() === status.toLowerCase(),
        );
      }

      if (service && service !== "all") {
        const s = service.toLowerCase();
        results = results.filter(
          (r) =>
            r.service.toLowerCase().includes(s) ||
            r.kind.toLowerCase() === s,
        );
      }

      if (date && typeof date === "string" && date.trim()) {
        results = results.filter(
          (r) => r.createdAt.slice(0, 10) === date.trim(),
        );
      }

      return results;
    },
    get(id) {
      const row = db.prepare("SELECT * FROM enquiries WHERE id = ?").get(id);
      return row ? decrypt(row) : null;
    },
    exportAll() {
      purge();
      return db
        .prepare("SELECT * FROM enquiries ORDER BY created_at DESC")
        .all()
        .map(decrypt);
    },
    setStatus(id, status) {
      return db
        .prepare("UPDATE enquiries SET status = ? WHERE id = ?")
        .run(status, id).changes;
    },
    updateEnquiryStatus(id, newStatus) {
      const allowed = ["New", "Pending", "In Progress", "Completed", "Rejected"];
      if (!allowed.includes(newStatus)) {
        return false;
      }
      return (
        db
          .prepare("UPDATE enquiries SET status = ? WHERE id = ?")
          .run(newStatus, id).changes > 0
      );
    },
    remove(id) {
      return db.prepare("DELETE FROM enquiries WHERE id = ?").run(id).changes;
    },

    // =======================================================================
    // FEEDBACK
    // =======================================================================
    saveFeedback({ name, service, rating, comment, verified = 1 }) {
      const id = `FB-${randomBytes(6).toString("hex").toUpperCase()}`;
      const createdAt = new Date().toISOString();
      db.prepare(
        "INSERT INTO feedback (id, created_at, name, service, rating, comment, verified, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'published')",
      ).run(id, createdAt, name, service, rating, comment, verified ? 1 : 0);
      return {
        id,
        createdAt,
        name,
        service,
        rating,
        comment,
        verified: Boolean(verified),
        status: "published",
      };
    },
    getFeedbackList(service = null) {
      const query = service
        ? "SELECT id, created_at as createdAt, name, service, rating, comment, verified FROM feedback WHERE status = 'published' AND service = ? ORDER BY created_at DESC"
        : "SELECT id, created_at as createdAt, name, service, rating, comment, verified FROM feedback WHERE status = 'published' ORDER BY created_at DESC";
      const rows = service
        ? db.prepare(query).all(service)
        : db.prepare(query).all();
      return rows.map((r) => ({ ...r, verified: Boolean(r.verified) }));
    },
    getFeedbackListAll() {
      const rows = db
        .prepare(
          "SELECT id, created_at as createdAt, name, service, rating, comment, verified, status FROM feedback ORDER BY created_at DESC",
        )
        .all();
      return rows.map((r) => ({ ...r, verified: Boolean(r.verified) }));
    },
    getFeedbackSummary() {
      const stats = db
        .prepare(
          "SELECT COUNT(*) as total, AVG(rating) as average FROM feedback WHERE status = 'published'",
        )
        .get();
      const counts = db
        .prepare(
          "SELECT rating, COUNT(*) as count FROM feedback WHERE status = 'published' GROUP BY rating",
        )
        .all();
      const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      for (const item of counts) {
        breakdown[item.rating] = item.count;
      }
      return {
        total: stats.total || 0,
        average: stats.average ? Math.round(stats.average * 10) / 10 : 5.0,
        breakdown,
      };
    },

    // =======================================================================
    // TECHNICIANS
    // =======================================================================
    getTechnicians({ status, availability, search } = {}) {
      let query = "SELECT * FROM technicians WHERE 1=1";
      const params = [];

      if (status) {
        query += " AND active_status = ?";
        params.push(status);
      }
      if (availability) {
        query += " AND availability = ?";
        params.push(availability);
      }
      if (search) {
        query += " AND (name LIKE ? OR phone LIKE ? OR id LIKE ? OR skills LIKE ? OR home_area LIKE ?)";
        const term = `%${search}%`;
        params.push(term, term, term, term, term);
      }
      query += " ORDER BY id ASC";
      const rows = db.prepare(query).all(...params);
      return rows.map((r) => {
        const { password_hash, temp_otp_hash, temp_otp_expires, temp_otp_attempts, ...safe } = r;
        return safe;
      });
    },

    getTechnician(id) {
      const tech = db.prepare("SELECT * FROM technicians WHERE id = ?").get(id);
      if (!tech) return null;
      const { password_hash, temp_otp_hash, temp_otp_expires, temp_otp_attempts, ...safe } = tech;
      return safe;
    },

    getTechnicianByPhone(phone) {
      const cleanPhone = String(phone).replace(/\D/g, "").slice(-10);
      const tech = db
        .prepare("SELECT * FROM technicians WHERE phone LIKE ?")
        .get(`%${cleanPhone}`);
      if (!tech) return null;
      const { password_hash, temp_otp_hash, temp_otp_expires, temp_otp_attempts, ...safe } = tech;
      return safe;
    },

    getTechnicianTokenVersion(techId) {
      if (!techId) return null;
      const row = db.prepare("SELECT token_version FROM technicians WHERE id = ?").get(techId);
      return row ? (row.token_version || 1) : null;
    },

    getTechnicianAuthState(techId) {
      if (!techId) return null;
      const row = db
        .prepare("SELECT token_version, active_status FROM technicians WHERE id = ?")
        .get(techId);
      if (!row) return null;
      return {
        tokenVersion: row.token_version || 1,
        activeStatus: row.active_status,
      };
    },

    revokeTechnicianSession(techId) {
      if (!techId) return false;
      return (
        db
          .prepare("UPDATE technicians SET token_version = token_version + 1 WHERE id = ?")
          .run(techId).changes > 0
      );
    },

    setTechnicianPassword(techId, newPassword) {
      if (!techId || !newPassword || typeof newPassword !== "string" || newPassword.length < 8) {
        throw new Error("Password must be at least 8 characters long.");
      }
      const newHash = hashPassword(newPassword);
      const res = db.prepare(`
        UPDATE technicians SET
          password_hash = ?,
          token_version = token_version + 1,
          temp_otp_hash = NULL,
          temp_otp_expires = NULL,
          temp_otp_attempts = 0,
          updated_at = ?
        WHERE id = ?
      `).run(newHash, new Date().toISOString(), techId);
      return res.changes > 0;
    },

    generateTechnicianResetOtp(identifier) {
      if (!identifier || typeof identifier !== "string") return null;
      const clean = identifier.trim();
      let tech = null;
      if (clean.toUpperCase().startsWith("UPTECH")) {
        tech = db.prepare("SELECT * FROM technicians WHERE id = ?").get(clean.toUpperCase());
      } else {
        const digits = clean.replace(/\D/g, "").slice(-10);
        if (digits.length >= 10) {
          tech = db.prepare("SELECT * FROM technicians WHERE phone LIKE ?").get(`%${digits}`);
        }
      }
      if (!tech || tech.active_status !== "Active") return null;

      const code = randomInt(100000, 1000000).toString();
      const codeHash = hashPassword(code);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      db.prepare(`
        UPDATE technicians SET
          temp_otp_hash = ?,
          temp_otp_expires = ?,
          temp_otp_attempts = 0,
          updated_at = ?
        WHERE id = ?
      `).run(codeHash, expiresAt, new Date().toISOString(), tech.id);

      return {
        techId: tech.id,
        phone: tech.phone,
        otp: code,
        expiresAt,
      };
    },

    verifyTechnicianResetOtp(identifier, otp, newPassword) {
      if (!identifier || !otp || !newPassword || typeof newPassword !== "string" || newPassword.length < 8) {
        return { success: false, message: "Invalid parameters or password too short (min 8 chars)." };
      }
      const clean = identifier.trim();
      let tech = null;
      if (clean.toUpperCase().startsWith("UPTECH")) {
        tech = db.prepare("SELECT * FROM technicians WHERE id = ?").get(clean.toUpperCase());
      } else {
        const digits = clean.replace(/\D/g, "").slice(-10);
        if (digits.length >= 10) {
          tech = db.prepare("SELECT * FROM technicians WHERE phone LIKE ?").get(`%${digits}`);
        }
      }
      if (!tech || tech.active_status !== "Active" || !tech.temp_otp_hash || !tech.temp_otp_expires) {
        return { success: false, message: "No active password reset request found." };
      }

      const nowIso = new Date().toISOString();
      if (new Date(tech.temp_otp_expires).getTime() <= Date.now()) {
        db.prepare(`
          UPDATE technicians SET
            temp_otp_hash = NULL,
            temp_otp_expires = NULL,
            temp_otp_attempts = 0,
            updated_at = ?
          WHERE id = ?
        `).run(nowIso, tech.id);
        return { success: false, message: "Verification code has expired. Please request a new one." };
      }

      const currentAttempts = tech.temp_otp_attempts || 0;
      if (currentAttempts >= 5) {
        db.prepare(`
          UPDATE technicians SET
            temp_otp_hash = NULL,
            temp_otp_expires = NULL,
            temp_otp_attempts = 0,
            updated_at = ?
          WHERE id = ?
        `).run(nowIso, tech.id);
        return {
          success: false,
          message: "Too many failed verification attempts. Verification code has been invalidated. Please request a new one.",
        };
      }

      const isOtpValid = verifyPassword(String(otp).trim(), tech.temp_otp_hash);
      if (!isOtpValid) {
        const nextAttempts = currentAttempts + 1;
        if (nextAttempts >= 5) {
          db.prepare(`
            UPDATE technicians SET
              temp_otp_hash = NULL,
              temp_otp_expires = NULL,
              temp_otp_attempts = 0,
              updated_at = ?
            WHERE id = ?
          `).run(nowIso, tech.id);
          return {
            success: false,
            message: "Too many failed verification attempts. Verification code has been invalidated. Please request a new one.",
          };
        }
        db.prepare(`
          UPDATE technicians SET
            temp_otp_attempts = ?,
            updated_at = ?
          WHERE id = ?
        `).run(nextAttempts, nowIso, tech.id);
        return { success: false, message: "Incorrect verification code." };
      }

      const newHash = hashPassword(newPassword);
      const consumeResult = db.prepare(`
        UPDATE technicians SET
          password_hash = ?,
          token_version = token_version + 1,
          temp_otp_hash = NULL,
          temp_otp_expires = NULL,
          temp_otp_attempts = 0,
          updated_at = ?
        WHERE id = ? AND temp_otp_hash = ?
      `).run(newHash, nowIso, tech.id, tech.temp_otp_hash);

      if (consumeResult.changes === 0) {
        return { success: false, message: "Verification code has already been used or invalidated." };
      }

      return { success: true, message: "Technician credentials updated successfully." };
    },

    createTechnician(tech) {
      const id = tech.id || `UPTECH${String(Date.now()).slice(-4)}`;
      const now = new Date().toISOString();
      let techHash = null;
      if (tech.password !== undefined && tech.password !== null && tech.password !== "") {
        if (typeof tech.password !== "string" || tech.password.length < 8) {
          throw new Error("Technician password must be at least 8 characters long.");
        }
        techHash = hashPassword(tech.password);
      }

      db.prepare(`
        INSERT INTO technicians (
          id, name, phone, base_pincode, home_area, skills,
          service_type, daily_capacity, availability, active_status, notes,
          password_hash, token_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        tech.name,
        tech.phone,
        tech.base_pincode || "",
        tech.home_area || "",
        tech.skills || "",
        tech.service_type || "Repair, Installation, AMC",
        tech.daily_capacity || 4,
        tech.availability || "Available",
        tech.active_status || "Active",
        tech.notes || "",
        techHash,
        1,
        now,
        now,
      );
      return this.getTechnician(id);
    },

    updateTechnician(id, updates) {
      const current = this.getTechnician(id);
      if (!current) return null;
      const now = new Date().toISOString();

      const merged = {
        name: updates.name ?? current.name,
        phone: updates.phone ?? current.phone,
        base_pincode: updates.base_pincode ?? current.base_pincode,
        home_area: updates.home_area ?? current.home_area,
        skills: updates.skills ?? current.skills,
        service_type: updates.service_type ?? current.service_type,
        daily_capacity: updates.daily_capacity ?? current.daily_capacity,
        availability: updates.availability ?? current.availability,
        active_status: updates.active_status ?? current.active_status,
        notes: updates.notes ?? current.notes,
      };

      const shouldRevokeTokens =
        merged.active_status === "Inactive" && current.active_status !== "Inactive";

      db.prepare(`
        UPDATE technicians SET
          name = ?, phone = ?, base_pincode = ?, home_area = ?,
          skills = ?, service_type = ?, daily_capacity = ?,
          availability = ?, active_status = ?, notes = ?,
          token_version = token_version + ?, updated_at = ?
        WHERE id = ?
      `).run(
        merged.name,
        merged.phone,
        merged.base_pincode,
        merged.home_area,
        merged.skills,
        merged.service_type,
        merged.daily_capacity,
        merged.availability,
        merged.active_status,
        merged.notes,
        shouldRevokeTokens ? 1 : 0,
        now,
        id,
      );
      return this.getTechnician(id);
    },

    deleteTechnician(id) {
      return db.prepare("DELETE FROM technicians WHERE id = ?").run(id).changes > 0;
    },

    // =======================================================================
    // PIN MAPPINGS
    // =======================================================================
    getPinMappings({ pincode, district, applianceCategory, coverageStatus, search } = {}) {
      let query = `
        SELECT m.*,
          t1.name as primary_tech_name, t1.phone as primary_tech_phone,
          t2.name as backup_tech_name, t2.phone as backup_tech_phone
        FROM pin_mappings m
        LEFT JOIN technicians t1 ON m.primary_tech_id = t1.id
        LEFT JOIN technicians t2 ON m.backup_tech_id = t2.id
        WHERE 1=1
      `;
      const params = [];

      if (pincode) {
        query += " AND m.pincode = ?";
        params.push(pincode);
      }
      if (district) {
        query += " AND m.district LIKE ?";
        params.push(`%${district}%`);
      }
      if (applianceCategory) {
        query += " AND (m.appliance_category = ? OR m.appliance_category = 'All Appliances')";
        params.push(applianceCategory);
      }
      if (coverageStatus) {
        query += " AND m.coverage_status = ?";
        params.push(coverageStatus);
      }
      if (search) {
        query += " AND (m.pincode LIKE ? OR m.district LIKE ? OR m.locality LIKE ? OR m.zone LIKE ?)";
        const term = `%${search}%`;
        params.push(term, term, term, term);
      }
      query += " ORDER BY m.pincode ASC, m.id ASC";
      return db.prepare(query).all(...params);
    },

    getPinMappingsByPincode(pincode) {
      return db
        .prepare(`
          SELECT m.*,
            t1.name as primary_tech_name, t1.phone as primary_tech_phone,
            t2.name as backup_tech_name, t2.phone as backup_tech_phone
          FROM pin_mappings m
          LEFT JOIN technicians t1 ON m.primary_tech_id = t1.id
          LEFT JOIN technicians t2 ON m.backup_tech_id = t2.id
          WHERE m.pincode = ?
          ORDER BY m.id ASC
        `)
        .all(String(pincode).trim());
    },

    getPinMapping(id) {
      return (
        db
          .prepare(`
            SELECT m.*,
              t1.name as primary_tech_name, t1.phone as primary_tech_phone,
              t2.name as backup_tech_name, t2.phone as backup_tech_phone
            FROM pin_mappings m
            LEFT JOIN technicians t1 ON m.primary_tech_id = t1.id
            LEFT JOIN technicians t2 ON m.backup_tech_id = t2.id
            WHERE m.id = ?
          `)
          .get(id) || null
      );
    },

    createPinMapping(mapping) {
      const id = mapping.id || `MAP-${randomBytes(4).toString("hex").toUpperCase()}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO pin_mappings (
          id, pincode, district, locality, appliance_category,
          primary_tech_id, backup_tech_id, zone, coverage_status, travel_notes,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        mapping.pincode,
        mapping.district,
        mapping.locality || "",
        mapping.appliance_category || "All Appliances",
        mapping.primary_tech_id || null,
        mapping.backup_tech_id || null,
        mapping.zone || "East UP",
        mapping.coverage_status || "Active",
        mapping.travel_notes || "",
        now,
        now,
      );
      return this.getPinMapping(id);
    },

    updatePinMapping(id, updates) {
      const current = this.getPinMapping(id);
      if (!current) return null;
      const now = new Date().toISOString();

      const merged = {
        pincode: updates.pincode ?? current.pincode,
        district: updates.district ?? current.district,
        locality: updates.locality ?? current.locality,
        appliance_category: updates.appliance_category ?? current.appliance_category,
        primary_tech_id: updates.primary_tech_id !== undefined ? updates.primary_tech_id : current.primary_tech_id,
        backup_tech_id: updates.backup_tech_id !== undefined ? updates.backup_tech_id : current.backup_tech_id,
        zone: updates.zone ?? current.zone,
        coverage_status: updates.coverage_status ?? current.coverage_status,
        travel_notes: updates.travel_notes ?? current.travel_notes,
      };

      db.prepare(`
        UPDATE pin_mappings SET
          pincode = ?, district = ?, locality = ?, appliance_category = ?,
          primary_tech_id = ?, backup_tech_id = ?, zone = ?,
          coverage_status = ?, travel_notes = ?, updated_at = ?
        WHERE id = ?
      `).run(
        merged.pincode,
        merged.district,
        merged.locality,
        merged.appliance_category,
        merged.primary_tech_id,
        merged.backup_tech_id,
        merged.zone,
        merged.coverage_status,
        merged.travel_notes,
        now,
        id,
      );
      return this.getPinMapping(id);
    },

    deletePinMapping(id) {
      return db.prepare("DELETE FROM pin_mappings WHERE id = ?").run(id).changes > 0;
    },

    // =======================================================================
    // SERVICE JOBS
    // =======================================================================
    getServiceJobs({ status, assignmentStatus, techId, search, date } = {}) {
      let query = `
        SELECT j.*,
          t1.name as primary_tech_name, t1.phone as primary_tech_phone,
          t2.name as backup_tech_name, t2.phone as backup_tech_phone,
          t3.name as assigned_tech_name, t3.phone as assigned_tech_phone
        FROM service_jobs j
        LEFT JOIN technicians t1 ON j.primary_tech_id = t1.id
        LEFT JOIN technicians t2 ON j.backup_tech_id = t2.id
        LEFT JOIN technicians t3 ON j.assigned_tech_id = t3.id
        WHERE 1=1
      `;
      const params = [];

      if (status) {
        query += " AND j.job_status = ?";
        params.push(status);
      }
      if (assignmentStatus) {
        query += " AND j.assignment_status = ?";
        params.push(assignmentStatus);
      }
      if (techId) {
        query += " AND (j.assigned_tech_id = ? OR j.primary_tech_id = ? OR j.backup_tech_id = ?)";
        params.push(techId, techId, techId);
      }
      if (date) {
        query += " AND j.job_date = ?";
        params.push(date);
      }
      if (search) {
        query += " AND (j.id LIKE ? OR j.customer_name LIKE ? OR j.customer_phone LIKE ? OR j.customer_pincode LIKE ? OR j.district LIKE ? OR j.appliance_category LIKE ?)";
        const term = `%${search}%`;
        params.push(term, term, term, term, term, term);
      }
      query += " ORDER BY j.created_at DESC";
      return db.prepare(query).all(...params);
    },

    getServiceJob(id) {
      return (
        db
          .prepare(`
            SELECT j.*,
              t1.name as primary_tech_name, t1.phone as primary_tech_phone,
              t2.name as backup_tech_name, t2.phone as backup_tech_phone,
              t3.name as assigned_tech_name, t3.phone as assigned_tech_phone
            FROM service_jobs j
            LEFT JOIN technicians t1 ON j.primary_tech_id = t1.id
            LEFT JOIN technicians t2 ON j.backup_tech_id = t2.id
            LEFT JOIN technicians t3 ON j.assigned_tech_id = t3.id
            WHERE j.id = ?
          `)
          .get(id) || null
      );
    },

    getTechnicianJobs(techId, { status } = {}) {
      let query = `
        SELECT j.*,
          t1.name as primary_tech_name, t2.name as backup_tech_name
        FROM service_jobs j
        LEFT JOIN technicians t1 ON j.primary_tech_id = t1.id
        LEFT JOIN technicians t2 ON j.backup_tech_id = t2.id
        WHERE j.assigned_tech_id = ?
      `;
      const params = [techId];
      if (status) {
        query += " AND j.job_status = ?";
        params.push(status);
      }
      query += " ORDER BY j.created_at DESC";
      return db.prepare(query).all(...params);
    },

    getTechnicianDailyJobCount(techId, date) {
      const d = date || new Date().toISOString().slice(0, 10);
      const row = db
        .prepare(`
          SELECT COUNT(*) as count FROM service_jobs
          WHERE assigned_tech_id = ? AND job_date = ? AND job_status != 'Cancelled'
        `)
        .get(techId, d);
      return row?.count || 0;
    },

    createServiceJob(job) {
      const id = job.id || `JOB-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
      const now = new Date().toISOString();
      const jobDate = job.job_date || now.slice(0, 10);

      db.prepare(`
        INSERT INTO service_jobs (
          id, job_date, created_at, customer_name, customer_phone, customer_email,
          customer_pincode, district, locality, address, appliance_category,
          service_type, problem_description, priority, primary_tech_id,
          backup_tech_id, assigned_tech_id, assignment_status, job_status,
          completion_date, customer_rating, technician_remarks, admin_notes,
          enquiry_ref
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        jobDate,
        now,
        job.customer_name,
        job.customer_phone,
        job.customer_email || "",
        job.customer_pincode,
        job.district || "",
        job.locality || "",
        job.address || "",
        job.appliance_category,
        job.service_type || "Repair",
        job.problem_description || "",
        job.priority || "Normal",
        job.primary_tech_id || null,
        job.backup_tech_id || null,
        job.assigned_tech_id || null,
        job.assignment_status || "Pending",
        job.job_status || "Pending",
        job.completion_date || null,
        job.customer_rating || null,
        job.technician_remarks || "",
        job.admin_notes || "",
        job.enquiry_ref || null,
      );

      this.recordJobStatusHistory(
        id,
        "System Allocation",
        "New",
        job.job_status || "Pending",
        `Job created with status: ${job.assignment_status || "Pending"}`,
      );

      return this.getServiceJob(id);
    },

    updateServiceJob(id, updates, changedBy = "System", notes = "") {
      const current = this.getServiceJob(id);
      if (!current) return null;

      const oldStatus = current.job_status;
      const newStatus = updates.job_status ?? current.job_status;

      const merged = {
        assigned_tech_id: updates.assigned_tech_id !== undefined ? updates.assigned_tech_id : current.assigned_tech_id,
        assignment_status: updates.assignment_status ?? current.assignment_status,
        job_status: newStatus,
        priority: updates.priority ?? current.priority,
        completion_date: updates.completion_date !== undefined ? updates.completion_date : current.completion_date,
        customer_rating: updates.customer_rating !== undefined ? updates.customer_rating : current.customer_rating,
        technician_remarks: updates.technician_remarks ?? current.technician_remarks,
        admin_notes: updates.admin_notes ?? current.admin_notes,
      };

      db.prepare(`
        UPDATE service_jobs SET
          assigned_tech_id = ?, assignment_status = ?, job_status = ?,
          priority = ?, completion_date = ?, customer_rating = ?,
          technician_remarks = ?, admin_notes = ?
        WHERE id = ?
      `).run(
        merged.assigned_tech_id,
        merged.assignment_status,
        merged.job_status,
        merged.priority,
        merged.completion_date,
        merged.customer_rating,
        merged.technician_remarks,
        merged.admin_notes,
        id,
      );

      if (oldStatus !== newStatus || notes || updates.assigned_tech_id !== current.assigned_tech_id) {
        this.recordJobStatusHistory(
          id,
          changedBy,
          oldStatus,
          newStatus,
          notes || `Status updated from ${oldStatus} to ${newStatus}`,
        );
      }

      return this.getServiceJob(id);
    },

    recordJobStatusHistory(jobId, changedBy, oldStatus, newStatus, notes = "") {
      db.prepare(`
        INSERT INTO job_status_history (job_id, changed_by, old_status, new_status, notes, timestamp)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(jobId, changedBy, oldStatus, newStatus, notes, new Date().toISOString());
    },

    getJobHistory(jobId) {
      return db
        .prepare("SELECT * FROM job_status_history WHERE job_id = ? ORDER BY timestamp DESC")
        .all(jobId);
    },

    // =======================================================================
    // DASHBOARD METRICS & STATS
    // =======================================================================
    getDashboardStats() {
      const totalTechnicians = db.prepare("SELECT COUNT(*) as c FROM technicians").get()?.c || 0;
      const activeTechnicians = db.prepare("SELECT COUNT(*) as c FROM technicians WHERE active_status = 'Active'").get()?.c || 0;
      const availableTechnicians = db.prepare("SELECT COUNT(*) as c FROM technicians WHERE active_status = 'Active' AND availability = 'Available'").get()?.c || 0;

      const coveredPins = db.prepare("SELECT COUNT(DISTINCT pincode) as c FROM pin_mappings WHERE coverage_status = 'Active'").get()?.c || 0;

      const totalJobs = db.prepare("SELECT COUNT(*) as c FROM service_jobs").get()?.c || 0;
      const pendingJobs = db.prepare("SELECT COUNT(*) as c FROM service_jobs WHERE job_status = 'Pending'").get()?.c || 0;
      const assignedJobs = db.prepare("SELECT COUNT(*) as c FROM service_jobs WHERE job_status = 'Assigned'").get()?.c || 0;
      const inProgressJobs = db.prepare("SELECT COUNT(*) as c FROM service_jobs WHERE job_status = 'In Progress'").get()?.c || 0;
      const completedJobs = db.prepare("SELECT COUNT(*) as c FROM service_jobs WHERE job_status = 'Completed'").get()?.c || 0;
      const manualAssignmentJobs = db.prepare("SELECT COUNT(*) as c FROM service_jobs WHERE job_status = 'Manual Assignment Required' OR assignment_status = 'Manual Assignment Required'").get()?.c || 0;

      const categoryDistribution = db.prepare(`
        SELECT appliance_category as category, COUNT(*) as count
        FROM service_jobs
        GROUP BY appliance_category
        ORDER BY count DESC
      `).all();

      const technicianLoads = db.prepare(`
        SELECT t.id, t.name, t.daily_capacity, t.availability, t.active_status,
          COUNT(CASE WHEN j.job_status IN ('Assigned', 'In Progress') THEN 1 END) as active_jobs,
          COUNT(CASE WHEN j.job_status = 'Completed' THEN 1 END) as completed_jobs
        FROM technicians t
        LEFT JOIN service_jobs j ON t.id = j.assigned_tech_id
        GROUP BY t.id
        ORDER BY t.id ASC
      `).all();

      return {
        technicians: {
          total: totalTechnicians,
          active: activeTechnicians,
          available: availableTechnicians,
        },
        pinCoverage: {
          totalPinsCovered: coveredPins,
        },
        jobs: {
          total: totalJobs,
          pending: pendingJobs,
          assigned: assignedJobs,
          inProgress: inProgressJobs,
          completed: completedJobs,
          manualAssignmentRequired: manualAssignmentJobs,
        },
        categoryDistribution,
        technicianLoads,
      };
    },

    // =======================================================================
    // AUTHENTICATION & SESSION MANAGEMENT
    // =======================================================================
    authenticateAdmin(usernameOrEmail, password) {
      if (
        !usernameOrEmail ||
        typeof usernameOrEmail !== "string" ||
        !password ||
        typeof password !== "string"
      ) {
        return null;
      }
      const clean = usernameOrEmail.trim().toLowerCase();
      if (!clean || password.length === 0) return null;

      // Match strictly by username or name
      const admin = db
        .prepare("SELECT * FROM admin_users WHERE LOWER(username) = ? OR LOWER(name) = ?")
        .get(clean, clean);
      if (!admin || !admin.password_hash) return null;

      // STRICT: Verify password against salted PBKDF2 hash ONLY
      // ALL hardcoded bypasses (admin, Admin@CP2026!, admin123) are REMOVED
      const isValid = verifyPassword(password, admin.password_hash);
      if (!isValid) return null;

      return {
        id: admin.id,
        username: admin.username,
        name: admin.name,
        role: admin.role,
        token_version: admin.token_version || 1,
      };
    },

    getAdminTokenVersion(adminId) {
      if (!adminId) return null;
      const row = db.prepare("SELECT token_version FROM admin_users WHERE id = ?").get(adminId);
      return row ? (row.token_version || 1) : null;
    },

    revokeAdminSession(adminId) {
      if (!adminId) return false;
      return (
        db
          .prepare("UPDATE admin_users SET token_version = token_version + 1 WHERE id = ?")
          .run(adminId).changes > 0
      );
    },

    updateAdminPassword(adminId, currentPassword, newPassword) {
      if (
        !adminId ||
        !currentPassword ||
        !newPassword ||
        typeof newPassword !== "string" ||
        newPassword.length < 8
      ) {
        throw new Error("Invalid request. Password must be at least 8 characters.");
      }
      const admin = db.prepare("SELECT * FROM admin_users WHERE id = ?").get(adminId);
      if (!admin || !verifyPassword(currentPassword, admin.password_hash)) {
        throw new Error("Current password verification failed.");
      }
      const newHash = hashPassword(newPassword);
      db.prepare(
        "UPDATE admin_users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?",
      ).run(newHash, adminId);
      return true;
    },

    authenticateTechnician(identifier, passwordOrPin) {
      if (
        !identifier ||
        typeof identifier !== "string" ||
        !passwordOrPin ||
        typeof passwordOrPin !== "string"
      ) {
        return null;
      }
      const clean = identifier.trim();
      const cleanPass = passwordOrPin.trim();
      if (!clean || !cleanPass) return null;

      let tech = null;
      if (clean.toUpperCase().startsWith("UPTECH")) {
        tech = db.prepare("SELECT * FROM technicians WHERE id = ?").get(clean.toUpperCase());
      } else {
        const digits = clean.replace(/\D/g, "").slice(-10);
        if (digits.length >= 10) {
          tech = db.prepare("SELECT * FROM technicians WHERE phone LIKE ?").get(`%${digits}`);
        }
      }

      if (!tech || !tech.password_hash) return null;
      if (tech.active_status !== "Active") return null;

      // STRICT: Verify password against salted PBKDF2 hash ONLY
      // ALL bypasses (empty, '1234', 'tech123', last 4 digits of phone, technician ID) are REMOVED
      const isValid = verifyPassword(cleanPass, tech.password_hash);
      if (!isValid) return null;

      return {
        id: tech.id,
        name: tech.name,
        phone: tech.phone,
        base_pincode: tech.base_pincode,
        home_area: tech.home_area,
        skills: tech.skills,
        service_type: tech.service_type,
        daily_capacity: tech.daily_capacity,
        availability: tech.availability,
        active_status: tech.active_status,
        notes: tech.notes,
        token_version: tech.token_version || 1,
      };
    },

    close() {
      db.close();
    },
  };
}

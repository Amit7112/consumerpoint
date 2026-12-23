import express from "express";
import compression from "compression";
import helmet from "helmet";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { applianceCategories, validateEnquiry, validateFeedback } from "../shared/validation.mjs";
import { getConfig } from "./config.mjs";
import { createStore } from "./store.mjs";
import { allocateTechnician } from "./allocation.mjs";
import { sendAdminEnquiryEmail } from "./email.mjs";

export function createApp(options = {}) {
  const config = options.config || getConfig();
  const store = options.store || createStore(config);
  const app = express();
  app.disable("x-powered-by");
  app.use(compression({ threshold: 1024 }));
  app.set("trust proxy", config.trustProxy !== false ? config.trustProxy : false);
  app.use(
    helmet({
      contentSecurityPolicy: options.csp || false,
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: config.production ? undefined : false,
    }),
  );
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("Origin");
    const allowed = [
      config.siteUrl,
      ...config.allowedOrigins,
      ...(!config.production ? [`${req.protocol}://${req.get("Host")}`] : []),
    ].filter(Boolean);
    if (
      (origin && !allowed.includes(origin)) ||
      (req.method === "POST" && req.get("Sec-Fetch-Site") === "cross-site")
    )
      return res.status(403).json({
        message:
          "Please submit this request directly from the Consumer Point website.",
      });
    next();
  });
  app.use(
    "/api",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: options.apiLimit || (config.production ? 150 : 2000),
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        message: "Too many requests. Please wait a few minutes and try again.",
      },
    }),
  );
  app.use(express.json({ limit: "30kb", strict: true }));

  // Form security challenges
  const tokenKey = createHmac("sha256", store.key)
    .update("consumer-point-form-challenge-v1")
    .digest();
  const signature = (text) =>
    createHmac("sha256", tokenKey).update(text).digest("hex");
  const signToken = (issuedAt = Date.now()) => {
    const unsigned = `${issuedAt}.${randomBytes(16).toString("hex")}`;
    return `${unsigned}.${signature(unsigned)}`;
  };
  const verifyToken = (token) => {
    if (
      typeof token !== "string" ||
      !/^\d{13}\.[a-f\d]{32}\.[a-f\d]{64}$/.test(token)
    )
      return false;
    const [timestamp, nonce, signed] = token.split(".");
    const age = Date.now() - Number(timestamp);
    if (age < (options.challengeMinAgeMs ?? 1000) || age > 2 * 60 * 60 * 1000)
      return false;
    return timingSafeEqual(
      Buffer.from(signed, "hex"),
      Buffer.from(signature(`${timestamp}.${nonce}`), "hex"),
    );
  };

  // JWT-style session tokens for Admin and Technicians
  const authSecret = createHmac("sha256", store.key)
    .update("consumer-point-auth-token-v1")
    .digest();

  function createAuthToken(payload) {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(
      JSON.stringify({
        ...payload,
        v: payload.token_version ?? payload.v ?? 1,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + (options.tokenLifetimeSec ?? 7 * 86400),
      }),
    ).toString("base64url");
    const sig = createHmac("sha256", authSecret)
      .update(`${header}.${body}`)
      .digest("base64url");
    return `${header}.${body}.${sig}`;
  }

  function verifyAuthToken(token) {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = createHmac("sha256", authSecret)
      .update(`${header}.${body}`)
      .digest("base64url");
    if (sig.length !== expectedSig.length) return null;
    if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
    try {
      const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
      if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) return null;

      // Verify token version and account active status against database
      if (payload.role === "admin" && payload.userId) {
        const currentVersion = store.getAdminTokenVersion(payload.userId);
        if (currentVersion === null || currentVersion !== payload.v) return null;
      } else if (payload.role === "technician" && payload.techId) {
        const authState = store.getTechnicianAuthState(payload.techId);
        if (
          !authState ||
          authState.activeStatus !== "Active" ||
          authState.tokenVersion !== payload.v
        ) {
          return null;
        }
      }

      return payload;
    } catch {
      return null;
    }
  }

  function requireAdmin(req, res, next) {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Admin authentication required." });
    }
    const token = auth.slice(7);
    const payload = verifyAuthToken(token);
    if (!payload) {
      return res.status(401).json({ message: "Session expired or invalid. Please log in again." });
    }
    if (payload.role !== "admin") {
      return res.status(403).json({ message: "Access forbidden. Admin role required." });
    }
    req.user = payload;
    next();
  }

  function requireTechnician(req, res, next) {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Technician authentication required." });
    }
    const token = auth.slice(7);
    const payload = verifyAuthToken(token);
    if (!payload) {
      return res.status(401).json({ message: "Session expired or invalid. Please log in again." });
    }
    if (payload.role !== "technician" || typeof payload.techId !== "string" || !payload.techId) {
      return res.status(403).json({ message: "Access forbidden. Technician role required." });
    }
    req.authTech = payload;
    next();
  }

  // Base endpoints
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/config", async (_req, res) => {
    const coverage = await readCoverage();
    res.json({
      ...config.business,
      coveragePublished: Boolean(coverage?.confirmed && coverage.areas.length),
    });
  });
  app.get("/api/form-token", (_req, res) => res.json({ token: signToken() }));

  const areasSchema = z.object({
    confirmed: z.boolean(),
    areas: z.array(
      z.object({
        city: z.string().trim().min(2),
        pins: z.array(z.string().regex(/^[1-9]\d{5}$/)),
        categories: z.array(z.enum(applianceCategories)).min(1),
        verified: z.literal(true),
      }),
    ),
  });
  const readCoverage = async () => {
    try {
      return areasSchema.parse(
        JSON.parse(await readFile(config.serviceAreasFile, "utf8")),
      );
    } catch {
      return null;
    }
  };

  app.get("/api/coverage", async (req, res) => {
    const location =
      typeof req.query.location === "string" ? req.query.location.trim() : "";
    const category = req.query.category;
    if (
      location.length < 2 ||
      location.length > 80 ||
      (/^\d+$/.test(location) && !/^[1-9]\d{5}$/.test(location)) ||
      !applianceCategories.includes(category)
    )
      return res.status(422).json({
        message:
          "Enter a city or valid Indian PIN code and choose an appliance category.",
      });
    const coverage = await readCoverage();
    if (!coverage?.confirmed || !coverage.areas.length)
      return res.json({
        status: "unconfirmed",
        message:
          "Verified service-area information is not available yet. Please send an enquiry with your city or PIN code, appliance, and service requirements so the team can confirm coverage.",
      });
    const matched = coverage.areas.find(
      (area) =>
        (area.city.toLowerCase() === location.toLowerCase() ||
          area.pins.includes(location)) &&
        area.categories.includes(category),
    );
    return res.json(
      matched
        ? {
            status: "available",
            message:
              "This location and appliance category are listed in the verified coverage data. Product eligibility, current capacity, charges, and an appointment still require confirmation.",
          }
        : {
            status: "unavailable",
            message:
              "This location and appliance category are not in the currently verified coverage list. You can send an enquiry to ask whether support can be arranged; availability is not confirmed.",
          },
    );
  });

  app.get("/api/pincodes", async (req, res) => {
    try {
      const data = JSON.parse(await readFile(config.pincodesFile, "utf8"));
      const { pincode, q, district, taluk } = req.query;
      let filtered = data;

      if (typeof pincode === "string" && pincode.trim()) {
        const pin = pincode.trim();
        filtered = filtered.filter((item) => item.pincode === pin);
      } else if (typeof q === "string" && q.trim()) {
        const query = q.trim().toLowerCase();
        filtered = filtered.filter(
          (item) =>
            item.pincode.includes(query) ||
            item.officeName.toLowerCase().includes(query) ||
            item.district.toLowerCase().includes(query) ||
            item.taluk.toLowerCase().includes(query),
        );
      }

      if (typeof district === "string" && district.trim()) {
        const d = district.trim().toLowerCase();
        filtered = filtered.filter((item) => item.district.toLowerCase() === d);
      }
      if (typeof taluk === "string" && taluk.trim()) {
        const t = taluk.trim().toLowerCase();
        filtered = filtered.filter((item) => item.taluk.toLowerCase() === t);
      }

      return res.json({
        total: filtered.length,
        items: filtered,
      });
    } catch {
      return res.status(500).json({ message: "Unable to load PIN code data." });
    }
  });

  app.get("/api/pincodes/:pincode", async (req, res) => {
    try {
      const pin = String(req.params.pincode).trim();
      const data = JSON.parse(await readFile(config.pincodesFile, "utf8"));
      const matches = data.filter((item) => item.pincode === pin);
      if (matches.length > 0) {
        return res.json({
          available: true,
          pincode: pin,
          locations: matches,
          message:
            "Great! Your location is listed in our service area. Contact our team to confirm service availability.",
        });
      }
      return res.json({
        available: false,
        pincode: pin,
        locations: [],
        message:
          "Sorry! We currently don't have this PIN code listed in our database. Please contact our team for assistance.",
      });
    } catch {
      return res.status(500).json({ message: "Unable to check PIN code." });
    }
  });

  const envelope = z
    .object({
      kind: z.enum(["contact", "service", "amc", "partnership", "career"]),
      vertical: z.enum(["sales", "service", "installation"]).optional(),
      data: z.record(z.string(), z.unknown()),
      token: z.string().max(200),
      website: z.string().max(200).default(""),
    })
    .strict();

  const submissionLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.submissionLimit || 8,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message:
        "You have reached the enquiry limit. Please wait 15 minutes before trying again.",
    },
  });

  // Customer Enquiry Submission + Automatic Technician Allocation
  app.post("/api/enquiries", submissionLimiter, (req, res) => {
    if (!req.is("application/json"))
      return res
        .status(415)
        .json({ message: "Please use the secure website enquiry form." });
    const parsed = envelope.safeParse(req.body);
    if (!parsed.success)
      return res.status(422).json({
        message:
          "The request format is invalid. Please check the form and try again.",
      });
    const { kind, vertical, data, token, website } = parsed.data;
    if (website || !verifyToken(token))
      return res.status(403).json({
        message:
          "The form security check expired or could not be verified. Please submit again.",
      });
    const hash = createHash("sha256").update(token).digest("hex");
    if (store.hasToken(hash))
      return res.status(409).json({
        message:
          "This request was already received. Please keep your original reference, or refresh the page for a new enquiry.",
      });
    const payloadInput =
      vertical && typeof data === "object" && data !== null && !("vertical" in data)
        ? { ...data, vertical }
        : data;
    const validation = validateEnquiry(kind, payloadInput);
    if (!validation.success)
      return res.status(422).json({
        message: "Please check the highlighted fields.",
        errors: validation.errors,
      });

    const resolvedVertical =
      vertical || (typeof validation.data.vertical === "string" ? validation.data.vertical : "");

    // 1. Save original encrypted enquiry
    const reference = store.save(kind, validation.data, hash, resolvedVertical);

    // 2. Dispatch non-blocking Resend email notification to admin
    sendAdminEnquiryEmail({
      reference,
      kind,
      vertical: resolvedVertical || undefined,
      name: validation.data.name,
      phone: validation.data.phone,
      email: validation.data.email,
      service: validation.data.category || validation.data.service || kind,
      message: validation.data.message || validation.data.details,
      pincode: validation.data.pin || validation.data.pincode,
      city: validation.data.city,
      address: validation.data.address,
      brandModel: validation.data.brandModel,
      deliveryStatus: validation.data.deliveryStatus,
      createdAt: new Date().toISOString(),
    }).catch((err) =>
      console.warn("[Email Notification Error]", err?.message || err),
    );

    return res.status(201).json({
      reference,
      ...(resolvedVertical ? { vertical: resolvedVertical } : {}),
      message:
        "Your enquiry has been securely recorded. Our team will contact you shortly.",
    });
  });

  // Customer Feedback
  app.get("/api/feedback", (req, res) => {
    const service = req.query.service ? String(req.query.service) : null;
    return res.json({
      items: store.getFeedbackList(service),
      summary: store.getFeedbackSummary(),
    });
  });

  const feedbackEnvelope = z
    .object({
      data: z.record(z.string(), z.unknown()),
      token: z.string().max(200),
      website: z.string().max(200).default(""),
    })
    .strict();

  app.post("/api/feedback", submissionLimiter, (req, res) => {
    if (!req.is("application/json"))
      return res
        .status(415)
        .json({ message: "Please use the feedback form." });
    const parsed = feedbackEnvelope.safeParse(req.body);
    if (!parsed.success)
      return res.status(422).json({
        message: "The request format is invalid. Please check the form.",
      });
    const { data, token, website } = parsed.data;
    if (website || !verifyToken(token))
      return res.status(403).json({
        message:
          "The security check expired or could not be verified. Please submit again.",
      });
    const validation = validateFeedback(data);
    if (!validation.success)
      return res.status(422).json({
        message: "Please complete all required feedback fields.",
        errors: validation.errors,
      });
    const item = store.saveFeedback(validation.data);
    return res.status(201).json({
      item,
      summary: store.getFeedbackSummary(),
      message: "Thank you for your valuable feedback! Your review has been recorded.",
    });
  });

  // =========================================================================
  // AUTHENTICATION & CREDENTIAL MANAGEMENT ROUTES
  // =========================================================================
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.authLimit ?? 5,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many login attempts from this network. Please wait 15 minutes before trying again.",
    },
  });

  const adminAccountLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.accountAuthLimit ?? options.authLimit ?? 5,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    validate: { keyGeneratorIpFallback: false },
    keyGenerator: (req) => {
      const raw = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
      return raw ? `admin:${raw}` : `admin-ip:${ipKeyGenerator(req.ip || "127.0.0.1")}`;
    },
    message: {
      message: "Too many failed login attempts for this administrator account. Please wait 15 minutes.",
    },
  });

  const techAccountLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.accountAuthLimit ?? options.authLimit ?? 5,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    validate: { keyGeneratorIpFallback: false },
    keyGenerator: (req) => {
      const raw = typeof req.body?.identifier === "string" ? req.body.identifier.trim() : "";
      if (!raw) return `tech-ip:${ipKeyGenerator(req.ip || "127.0.0.1")}`;
      if (raw.toUpperCase().startsWith("UPTECH")) return `tech:${raw.toUpperCase()}`;
      const digits = raw.replace(/\D/g, "").slice(-10);
      return digits ? `tech:${digits}` : `tech:${raw.toLowerCase()}`;
    },
    message: {
      message: "Too many failed login attempts for this technician account. Please wait 15 minutes.",
    },
  });

  const otpResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.otpLimit ?? options.authLimit ?? 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many password reset requests. Please wait 15 minutes before trying again.",
    },
  });

  app.post("/api/auth/admin/login", authLimiter, adminAccountLimiter, (req, res) => {
    const { username, password } = req.body || {};
    const admin = store.authenticateAdmin(username, password);
    if (!admin) {
      return res.status(401).json({ message: "Invalid administrator credentials." });
    }
    const token = createAuthToken({
      userId: admin.id,
      username: admin.username,
      name: admin.name,
      role: "admin",
      token_version: admin.token_version || 1,
    });
    return res.json({
      success: true,
      token,
      user: {
        id: admin.id,
        username: admin.username,
        name: admin.name,
        role: admin.role,
      },
    });
  });

  app.post("/api/auth/technician/login", authLimiter, techAccountLimiter, (req, res) => {
    const { identifier, password } = req.body || {};
    const tech = store.authenticateTechnician(identifier, password);
    if (!tech) {
      return res.status(401).json({
        message: "Invalid Technician ID or mobile number. Check credentials and try again.",
      });
    }
    const token = createAuthToken({
      techId: tech.id,
      phone: tech.phone,
      name: tech.name,
      role: "technician",
      token_version: tech.token_version || 1,
    });
    return res.json({
      success: true,
      token,
      technician: {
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
      },
    });
  });

  // Global session logout & revocation
  app.post("/api/auth/logout", (req, res) => {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Authentication required to logout." });
    }
    const token = auth.slice(7);
    const payload = verifyAuthToken(token);
    if (!payload) {
      return res.status(401).json({ message: "Invalid or expired session token." });
    }

    if (payload.role === "admin" && payload.userId) {
      store.revokeAdminSession(payload.userId);
    } else if (payload.techId) {
      store.revokeTechnicianSession(payload.techId);
    }

    return res.json({
      success: true,
      message: "Session revoked successfully. Logged out.",
    });
  });

  // Technician self-service password reset via time-bound OTP
  app.post("/api/auth/technician/request-reset", otpResetLimiter, (req, res) => {
    const { identifier } = req.body || {};
    if (!identifier) {
      return res.status(422).json({ message: "Technician ID or mobile number is required." });
    }
    const result = store.generateTechnicianResetOtp(identifier);
    if (!result) {
      return res.json({
        success: true,
        message: "If an active technician account matches this identifier, a verification code has been dispatched.",
      });
    }

    const payload = {
      success: true,
      message: "Verification code generated and dispatched.",
    };
    const isLocalHost =
      req.hostname === "localhost" ||
      req.hostname === "127.0.0.1" ||
      req.hostname === "::1";
    if (config.allowDevOtp && !config.production && isLocalHost) {
      payload.hint = `Dispatched to phone ending in ${result.phone.slice(-4)}`;
      payload._devOtp = result.otp;
    }
    return res.json(payload);
  });

  app.post("/api/auth/technician/reset-password", otpResetLimiter, (req, res) => {
    const { identifier, otp, newPassword } = req.body || {};
    if (!identifier || !otp || !newPassword) {
      return res.status(422).json({
        message: "Identifier, verification code, and new password are required.",
      });
    }
    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(422).json({
        message: "New password must be at least 8 characters long.",
      });
    }
    const outcome = store.verifyTechnicianResetOtp(identifier, otp, newPassword);
    if (!outcome.success) {
      return res.status(400).json({ message: outcome.message });
    }
    return res.json({ success: true, message: outcome.message });
  });

  // Admin password change endpoint
  app.post("/api/admin/change-password", requireAdmin, (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(422).json({ message: "Current and new passwords are required." });
    }
    try {
      store.updateAdminPassword(req.user.userId, currentPassword, newPassword);
      return res.json({
        success: true,
        message: "Password updated successfully. Other active sessions revoked.",
      });
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }
  });

  // Admin technician credential management
  app.post("/api/admin/technicians/:id/reset-password", requireAdmin, (req, res) => {
    const { password } = req.body || {};
    if (!password || typeof password !== "string" || password.length < 8) {
      return res.status(422).json({ message: "Password must be at least 8 characters long." });
    }
    try {
      const ok = store.setTechnicianPassword(req.params.id, password);
      if (!ok) return res.status(404).json({ message: "Technician not found." });
      return res.json({
        success: true,
        message: "Technician password successfully reset. Old sessions revoked.",
      });
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }
  });

  // =========================================================================
  // ADMIN DASHBOARD & MANAGEMENT API (Simplified Customer Enquiry Management)
  // =========================================================================
  app.get("/api/admin/stats", requireAdmin, (_req, res) => {
    const enquiries = store.listEnquiries();
    const feedback = store.getFeedbackListAll();
    const newCount = enquiries.filter((e) => e.status === "New").length;
    const pending = enquiries.filter((e) => e.status === "Pending").length;
    const inProgress = enquiries.filter((e) => e.status === "In Progress").length;
    const completed = enquiries.filter((e) => e.status === "Completed").length;
    const rejected = enquiries.filter((e) => e.status === "Rejected").length;
    return res.json({
      enquiries: {
        total: enquiries.length,
        new: newCount,
        pending,
        inProgress,
        completed,
        rejected,
        verticalCounts: {
          sales: enquiries.filter((e) => e.vertical === "sales").length,
          service: enquiries.filter((e) => e.vertical === "service").length,
          installation: enquiries.filter((e) => e.vertical === "installation").length,
          legacy: enquiries.filter((e) => !e.vertical).length,
        },
      },
      feedback: {
        total: feedback.length,
        average: store.getFeedbackSummary()?.average || 5,
      },
      ...store.getDashboardStats(),
    });
  });

  // Customer Enquiries listing & filtering
  app.get("/api/admin/enquiries", requireAdmin, (req, res) => {
    const { search, status, service, vertical, date } = req.query;
    const allowedVerticals = ["all", "sales", "service", "installation", "legacy"];
    const cleanVertical = vertical ? String(vertical).trim().toLowerCase() : undefined;
    if (cleanVertical && !allowedVerticals.includes(cleanVertical)) {
      return res.status(422).json({
        message: "Invalid vertical filter. Allowed values: sales, service, installation, legacy, all.",
      });
    }
    const items = store.listEnquiries({
      search: search ? String(search) : undefined,
      status: status ? String(status) : undefined,
      service: service ? String(service) : undefined,
      vertical: cleanVertical,
      date: date ? String(date) : undefined,
    });
    return res.json({ items, total: items.length });
  });

  // Enquiry Status Update (New / Pending / In Progress / Completed / Rejected)
  const enquiryStatusSchema = z
    .object({
      status: z.enum(["New", "Pending", "In Progress", "Completed", "Rejected"]),
    })
    .strict();

  const handleEnquiryStatusUpdate = (req, res) => {
    const idCheck = entityIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(422).json({ message: "Invalid enquiry ID format." });
    }
    const parsed = enquiryStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({
        message: "Invalid status. Allowed values: New, Pending, In Progress, Completed, Rejected.",
      });
    }
    const ok = store.updateEnquiryStatus(idCheck.data, parsed.data.status);
    if (!ok) {
      return res.status(404).json({ message: "Enquiry not found or update failed." });
    }
    return res.json({
      success: true,
      message: `Enquiry status updated to ${parsed.data.status}.`,
    });
  };
  app.patch("/api/admin/enquiries/:id/status", requireAdmin, handleEnquiryStatusUpdate);
  app.put("/api/admin/enquiries/:id/status", requireAdmin, handleEnquiryStatusUpdate);

  // Delete Customer Enquiry
  app.delete("/api/admin/enquiries/:id", requireAdmin, (req, res) => {
    const ok = store.remove(req.params.id);
    if (!ok) {
      return res.status(404).json({ message: "Enquiry not found or already deleted." });
    }
    return res.json({ success: true, message: "Enquiry deleted successfully." });
  });

  // Customer Feedback listing
  app.get("/api/admin/feedback", requireAdmin, (_req, res) => {
    const items = store.getFeedbackListAll();
    return res.json({
      items,
      total: items.length,
      summary: store.getFeedbackSummary(),
    });
  });

  // CSV Export Helpers (neutralize spreadsheet formula injection)
  function escapeCSVCell(val) {
    if (val === null || val === undefined) return '""';
    let str = String(val);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    str = str.replace(/"/g, '""');
    return `"${str}"`;
  }

  // Export Enquiries as CSV (supports ?vertical=sales|service|installation|legacy)
  app.get("/api/admin/export/enquiries", requireAdmin, (req, res) => {
    const rawVertical = req.query.vertical ? String(req.query.vertical).trim().toLowerCase() : "all";
    const allowedVerticals = ["all", "sales", "service", "installation", "legacy"];
    if (!allowedVerticals.includes(rawVertical)) {
      return res.status(422).json({
        message: "Invalid vertical export filter. Allowed values: sales, service, installation, legacy, all.",
      });
    }
    const enquiries = store.listEnquiries({
      vertical: rawVertical === "all" ? undefined : rawVertical,
    });
    const headers = [
      "Reference ID",
      "Vertical",
      "Submission Date (IST)",
      "Status",
      "Customer Name",
      "Mobile Number",
      "Email Address",
      "Category / Service",
      "Brand / Model",
      "Delivery Status",
      "PIN Code",
      "City / Location",
      "Customer Address",
      "Customer Message",
    ];

    const rows = enquiries.map((e) => [
      escapeCSVCell(e.id),
      escapeCSVCell(e.vertical || "legacy"),
      escapeCSVCell(
        new Date(e.createdAt).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        }),
      ),
      escapeCSVCell(e.status),
      escapeCSVCell(e.name),
      escapeCSVCell(e.phone),
      escapeCSVCell(e.email || ""),
      escapeCSVCell(e.service),
      escapeCSVCell(e.brandModel || ""),
      escapeCSVCell(e.deliveryStatus || ""),
      escapeCSVCell(e.pincode || ""),
      escapeCSVCell(e.city || ""),
      escapeCSVCell(e.address || ""),
      escapeCSVCell(e.message || ""),
    ]);

    const csvContent =
      "\uFEFF" +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");

    const fileSlug = rawVertical === "all" ? "enquiries" : `${rawVertical}-enquiries`;
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="consumer-point-${fileSlug}.csv"`,
    });
    return res.send(csvContent);
  });

  // Export Feedback as CSV
  app.get("/api/admin/export/feedback", requireAdmin, (_req, res) => {
    const feedback = store.getFeedbackListAll();
    const headers = [
      "Review ID",
      "Submission Date (IST)",
      "Customer Name",
      "Rating (Stars)",
      "Service Category",
      "Customer Review Comment",
      "Status",
      "Verified Customer",
    ];

    const rows = feedback.map((f) => [
      escapeCSVCell(f.id),
      escapeCSVCell(
        new Date(f.createdAt).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        }),
      ),
      escapeCSVCell(f.name),
      escapeCSVCell(f.rating),
      escapeCSVCell(f.service),
      escapeCSVCell(f.comment),
      escapeCSVCell(f.status || "published"),
      escapeCSVCell(f.verified ? "Yes" : "No"),
    ]);

    const csvContent =
      "\uFEFF" +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");

    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="consumer-point-feedback.csv"',
    });
    return res.send(csvContent);
  });

  // Technician management
  app.get("/api/admin/technicians", requireAdmin, (req, res) => {
    const { status, availability, search } = req.query;
    const technicians = store.getTechnicians({
      status: status ? String(status) : undefined,
      availability: availability ? String(availability) : undefined,
      search: search ? String(search) : undefined,
    });
    return res.json({ items: technicians });
  });

  app.post("/api/admin/technicians", requireAdmin, (req, res) => {
    const {
      name,
      phone,
      password,
      base_pincode,
      home_area,
      skills,
      service_type,
      daily_capacity,
      availability,
      active_status,
      notes,
    } = req.body || {};
    if (!name || !phone) {
      return res.status(422).json({ message: "Technician name and mobile number are required." });
    }
    if (password !== undefined && password !== null && password !== "") {
      if (typeof password !== "string" || password.length < 8) {
        return res.status(422).json({
          message: "Technician password must be at least 8 characters long.",
        });
      }
    }
    const created = store.createTechnician({
      name,
      phone,
      password: password || undefined,
      base_pincode,
      home_area,
      skills,
      service_type,
      daily_capacity: Number(daily_capacity) || 4,
      availability: availability || "Available",
      active_status: active_status || "Active",
      notes,
    });
    const requiresPasswordSetup = !password;
    return res.status(201).json({
      item: created,
      requiresPasswordSetup,
      message: requiresPasswordSetup
        ? "Technician registered. Set an individual password or use OTP reset before first login."
        : "Technician registered successfully.",
    });
  });

  const entityIdSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{3,40}$/);

  const adminUpdateTechnicianSchema = z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      phone: z.string().trim().regex(/^\+?[\d\s-]{10,16}$/).optional(),
      base_pincode: z.string().trim().regex(/^(\d{6})?$/).optional(),
      home_area: z.string().trim().max(240).optional(),
      skills: z.string().trim().max(500).optional(),
      service_type: z.string().trim().max(200).optional(),
      daily_capacity: z.number().int().min(1).max(50).optional(),
      availability: z.enum(["Available", "On Leave", "Busy", "Unavailable"]).optional(),
      active_status: z.enum(["Active", "Inactive"]).optional(),
      notes: z.string().trim().max(1000).optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one valid technician field must be provided.",
    });

  app.put("/api/admin/technicians/:id", requireAdmin, (req, res) => {
    const idCheck = entityIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(422).json({ message: "Invalid technician ID format." });
    }
    const parsed = adminUpdateTechnicianSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({
        message: "Invalid technician update payload.",
        errors: parsed.error.issues.map((i) => i.message),
      });
    }
    const updated = store.updateTechnician(idCheck.data, parsed.data);
    if (!updated) {
      return res.status(404).json({ message: "Technician not found." });
    }
    return res.json({ item: updated, message: "Technician details updated." });
  });

  app.delete("/api/admin/technicians/:id", requireAdmin, (req, res) => {
    const ok = store.deleteTechnician(req.params.id);
    if (!ok) {
      return res.status(404).json({ message: "Technician not found or could not be removed." });
    }
    return res.json({ success: true, message: "Technician removed." });
  });

  // PIN Mapping management
  app.get("/api/admin/pin-mappings", requireAdmin, (req, res) => {
    const { pincode, district, applianceCategory, coverageStatus, search } = req.query;
    const items = store.getPinMappings({
      pincode: pincode ? String(pincode) : undefined,
      district: district ? String(district) : undefined,
      applianceCategory: applianceCategory ? String(applianceCategory) : undefined,
      coverageStatus: coverageStatus ? String(coverageStatus) : undefined,
      search: search ? String(search) : undefined,
    });
    return res.json({ items });
  });

  app.post("/api/admin/pin-mappings", requireAdmin, (req, res) => {
    const { pincode, district, locality, appliance_category, primary_tech_id, backup_tech_id, zone, coverage_status, travel_notes } = req.body || {};
    if (!pincode || !district) {
      return res.status(422).json({ message: "PIN code and district are required." });
    }
    const created = store.createPinMapping({
      pincode,
      district,
      locality,
      appliance_category,
      primary_tech_id,
      backup_tech_id,
      zone,
      coverage_status,
      travel_notes,
    });
    return res.status(201).json({ item: created, message: "PIN coverage mapping created." });
  });

  app.put("/api/admin/pin-mappings/:id", requireAdmin, (req, res) => {
    const updated = store.updatePinMapping(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ message: "PIN mapping not found." });
    }
    return res.json({ item: updated, message: "PIN mapping updated." });
  });

  app.delete("/api/admin/pin-mappings/:id", requireAdmin, (req, res) => {
    const ok = store.deletePinMapping(req.params.id);
    if (!ok) {
      return res.status(404).json({ message: "PIN mapping not found." });
    }
    return res.json({ success: true, message: "PIN mapping deleted." });
  });

  // Service Jobs management
  app.get("/api/admin/service-jobs", requireAdmin, (req, res) => {
    const { status, assignmentStatus, techId, search, date } = req.query;
    const items = store.getServiceJobs({
      status: status ? String(status) : undefined,
      assignmentStatus: assignmentStatus ? String(assignmentStatus) : undefined,
      techId: techId ? String(techId) : undefined,
      search: search ? String(search) : undefined,
      date: date ? String(date) : undefined,
    });
    return res.json({ items });
  });

  app.get("/api/admin/service-jobs/:id", requireAdmin, (req, res) => {
    const item = store.getServiceJob(req.params.id);
    if (!item) {
      return res.status(404).json({ message: "Service job not found." });
    }
    const history = store.getJobHistory(req.params.id);
    return res.json({ item, history });
  });

  const adminUpdateServiceJobSchema = z
    .object({
      assigned_tech_id: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{3,40}$/)
        .nullable()
        .optional(),
      assignment_status: z
        .enum([
          "Auto Assigned (Primary)",
          "Auto Assigned (Backup)",
          "Manual Override",
          "Manual Assignment Required",
          "Pending",
        ])
        .optional(),
      job_status: z
        .enum([
          "Pending",
          "Assigned",
          "In Progress",
          "Completed",
          "Cancelled",
          "Manual Assignment Required",
        ])
        .optional(),
      priority: z.enum(["Normal", "Urgent", "Emergency"]).optional(),
      completion_date: z
        .string()
        .trim()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .optional(),
      customer_rating: z.number().int().min(1).max(5).nullable().optional(),
      technician_remarks: z.string().trim().max(1000).optional(),
      admin_notes: z.string().trim().max(1000).optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one valid service job field must be provided.",
    });

  app.put("/api/admin/service-jobs/:id", requireAdmin, (req, res) => {
    const idCheck = entityIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(422).json({ message: "Invalid service job ID format." });
    }
    const parsed = adminUpdateServiceJobSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({
        message: "Invalid service job update payload.",
        errors: parsed.error.issues.map((i) => i.message),
      });
    }
    if (parsed.data.assigned_tech_id) {
      const assignedTech = store.getTechnician(parsed.data.assigned_tech_id);
      if (!assignedTech) {
        return res.status(422).json({ message: "Assigned technician does not exist." });
      }
    }
    const updated = store.updateServiceJob(
      idCheck.data,
      parsed.data,
      `Admin (${req.user.name})`,
      parsed.data.admin_notes || "Job details edited by administrator",
    );
    if (!updated) {
      return res.status(404).json({ message: "Service job not found." });
    }
    return res.json({ item: updated, message: "Service job updated." });
  });

  app.post("/api/admin/service-jobs/:id/override", requireAdmin, (req, res) => {
    const { assigned_tech_id, notes } = req.body || {};
    if (!assigned_tech_id) {
      return res.status(422).json({ message: "Please select a technician to assign." });
    }
    const tech = store.getTechnician(assigned_tech_id);
    if (!tech) {
      return res.status(404).json({ message: "Selected technician does not exist." });
    }

    const updated = store.updateServiceJob(
      req.params.id,
      {
        assigned_tech_id,
        assignment_status: "Manual Override",
        job_status: "Assigned",
        admin_notes: notes || `Manually assigned to ${tech.name} by administrator.`,
      },
      `Admin (${req.user.name})`,
      `Manual assignment override -> ${tech.name} (${tech.id}). ${notes || ""}`,
    );

    if (!updated) {
      return res.status(404).json({ message: "Service job not found." });
    }
    return res.json({ item: updated, message: `Successfully assigned to ${tech.name}.` });
  });

  // Export full system backup
  app.get("/api/admin/export", requireAdmin, (_req, res) => {
    const technicians = store.getTechnicians();
    const pinMappings = store.getPinMappings();
    const serviceJobs = store.getServiceJobs();
    const stats = store.getDashboardStats();

    res.set("Content-Disposition", 'attachment; filename="consumer-point-data-backup.json"');
    return res.json({
      exportDate: new Date().toISOString(),
      stats,
      technicians,
      pinMappings,
      serviceJobs,
    });
  });

  // =========================================================================
  // TECHNICIAN PORTAL API (Role isolated)
  // =========================================================================
  app.get("/api/technician/profile", requireTechnician, (req, res) => {
    const tech = store.getTechnician(req.authTech.techId);
    if (!tech) {
      return res.status(404).json({ message: "Technician profile not found." });
    }
    return res.json({ technician: tech });
  });

  app.put("/api/technician/profile", requireTechnician, (req, res) => {
    const { availability } = req.body || {};
    if (!["Available", "On Leave", "Busy", "Unavailable"].includes(availability)) {
      return res.status(422).json({ message: "Invalid availability status." });
    }
    const updated = store.updateTechnician(req.authTech.techId, { availability });
    return res.json({ technician: updated, message: `Availability status set to ${availability}.` });
  });

  app.get("/api/technician/jobs", requireTechnician, (req, res) => {
    const { status } = req.query;
    const jobs = store.getTechnicianJobs(req.authTech.techId, {
      status: status ? String(status) : undefined,
    });
    return res.json({ items: jobs });
  });

  const technicianJobActionSchema = z
    .object({
      action: z.enum(["accept", "reject", "complete", "update_status"]),
      remarks: z.string().trim().max(1000).optional(),
      job_status: z.enum(["Assigned", "In Progress", "Completed"]).optional(),
    })
    .strict()
    .superRefine((val, ctx) => {
      if (val.action === "update_status" && !val.job_status) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "job_status is required when action is update_status.",
        });
      }
      if (val.action !== "update_status" && val.job_status !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "job_status is only allowed when action is update_status.",
        });
      }
    });

  app.get("/api/technician/jobs/:id", requireTechnician, (req, res) => {
    const idCheck = entityIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(422).json({ message: "Invalid job ID format." });
    }
    const job = store.getServiceJob(idCheck.data);
    if (!job || job.assigned_tech_id !== req.authTech.techId) {
      return res.status(404).json({ message: "Job not found or not assigned to you." });
    }
    const history = store.getJobHistory(idCheck.data);
    return res.json({ item: job, history });
  });

  app.post("/api/technician/jobs/:id/action", requireTechnician, (req, res) => {
    const idCheck = entityIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      return res.status(422).json({ message: "Invalid job ID format." });
    }
    const parsed = technicianJobActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({
        message: "Invalid job action payload.",
        errors: parsed.error.issues.map((i) => i.message),
      });
    }

    const job = store.getServiceJob(idCheck.data);
    if (!job || job.assigned_tech_id !== req.authTech.techId) {
      return res.status(404).json({ message: "Job not found or not assigned to you." });
    }

    const { action, remarks, job_status } = parsed.data;
    let updates = {};
    let noteText = "";

    if (action === "accept") {
      updates = { job_status: "In Progress" };
      noteText = `Job accepted by technician ${req.authTech.name}. Service underway.`;
    } else if (action === "reject") {
      updates = {
        assigned_tech_id: null,
        assignment_status: "Manual Assignment Required",
        job_status: "Manual Assignment Required",
        technician_remarks: remarks || "Declined by assigned technician.",
      };
      noteText = `Technician ${req.authTech.name} declined job: ${remarks || "No reason specified"}. Flagged for manual reallocation.`;
    } else if (action === "complete") {
      updates = {
        job_status: "Completed",
        completion_date: new Date().toISOString().slice(0, 10),
        technician_remarks: remarks || "Service completed successfully.",
      };
      noteText = `Job marked completed by technician ${req.authTech.name}. Remarks: ${remarks || "None"}`;
    } else if (action === "update_status") {
      updates = {
        job_status,
        technician_remarks: remarks || job.technician_remarks,
      };
      noteText = `Status updated to ${job_status} by technician ${req.authTech.name}`;
    }

    const updated = store.updateServiceJob(
      job.id,
      updates,
      `Technician (${req.authTech.name})`,
      noteText,
    );

    return res.json({ item: updated, message: "Job updated successfully." });
  });

  // Fallthrough 404
  app.use("/api", (_req, res) =>
    res.status(404).json({ message: "This endpoint does not exist." }),
  );

  app.use((error, _req, res, _next) => {
    if (error.type === "entity.too.large")
      return res.status(413).json({
        message: "The request is too large. Please shorten the description.",
      });
    if (error instanceof SyntaxError)
      return res.status(400).json({
        message: "The submitted request could not be read. Please try again.",
      });
    console.error("Request processing failed:", error.code || error.name);
    return res.status(500).json({
      message: "Your enquiry could not be saved. Please try again shortly.",
    });
  });

  const retentionTimer = setInterval(
    () => {
      try {
        store.purge();
      } catch {
        console.error("Retention cleanup failed. Operator review required.");
      }
    },
    60 * 60 * 1000,
  );
  retentionTimer.unref();

  return {
    app,
    config,
    store,
    signToken,
    createAuthToken,
    close: () => {
      clearInterval(retentionTimer);
      store.close();
    },
  };
}

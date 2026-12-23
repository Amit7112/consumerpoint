import { useState, useEffect, useMemo } from "react";
import {
  ClipboardList,
  MessageSquare,
  Search,
  Download,
  LogOut,
  RefreshCw,
  Shield,
  Phone,
  Mail,
  MapPin,
  Clock,
  CheckCircle2,
  AlertCircle,
  Eye,
  X,
  Star,
  MessageCircle,
  Sparkles,
  Trash2,
  ShoppingBag,
  Wrench,
  Settings2,
} from "lucide-react";
import { SEO } from "../components/UI";
import { defaultFeedbackItems } from "./Feedback";
import { defaultEnquiryItems } from "../data";

type AdminUser = {
  id: string;
  username: string;
  name: string;
  role: string;
};

type EnquiryStatus = "New" | "Pending" | "In Progress" | "Completed" | "Rejected";
type EnquiryTab = "sales" | "service" | "installation" | "enquiries" | "feedback";

type Enquiry = {
  id: string;
  createdAt: string;
  kind: string;
  vertical?: "sales" | "service" | "installation" | "";
  status: EnquiryStatus;
  name: string;
  phone: string;
  email?: string;
  service: string;
  brandModel?: string;
  deliveryStatus?: string;
  message?: string;
  pincode?: string;
  city?: string;
  address?: string;
  contactMethod?: string;
  preferredDate?: string;
};

type FeedbackItem = {
  id: string;
  createdAt: string;
  name: string;
  service: string;
  rating: number;
  comment: string;
  verified: boolean;
  status?: string;
};

export default function AdminDashboardPage() {
  // Authentication states
  const [user, setUser] = useState<AdminUser | null>(null);
  const [token, setToken] = useState<string>("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");

  // Navigation tab
  const [activeTab, setActiveTab] = useState<EnquiryTab>("sales");
  const [legacyOnly, setLegacyOnly] = useState(false);

  // Data states
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Search & Filter states (Customer Enquiries)
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [serviceFilter, setServiceFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("");

  // Feedback filter
  const [feedbackRatingFilter, setFeedbackRatingFilter] = useState<string>("all");

  // Detail Modal state
  const [selectedEnquiry, setSelectedEnquiry] = useState<Enquiry | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  // Load existing session and initial offline data on mount
  useEffect(() => {
    const savedToken = localStorage.getItem("cp_admin_token");
    const savedUser = localStorage.getItem("cp_admin_user");
    if (savedToken && savedUser) {
      try {
        setToken(savedToken);
        setUser(JSON.parse(savedUser));
      } catch {
        localStorage.removeItem("cp_admin_token");
        localStorage.removeItem("cp_admin_user");
      }
    }

    // Load initial feedback and enquiries from storage
    try {
      const localReviews: FeedbackItem[] = JSON.parse(
        localStorage.getItem("cp_user_feedback") || "[]",
      );
      const mergedFb = [
        ...localReviews,
        ...defaultFeedbackItems.filter(
          (b) => !localReviews.some((l) => l.id === b.id),
        ),
      ];
      setFeedback(mergedFb);
    } catch {
      setFeedback(defaultFeedbackItems);
    }

    try {
      const localEnq: Enquiry[] = JSON.parse(
        localStorage.getItem("cp_user_enquiries") || "[]",
      );
      const mergedEnq = [
        ...localEnq,
        ...defaultEnquiryItems.filter(
          (b) => !localEnq.some((l) => l.id === b.id),
        ),
      ];
      setEnquiries(mergedEnq);
    } catch {
      setEnquiries(defaultEnquiryItems);
    }
  }, []);

  // Fetch data when authenticated
  useEffect(() => {
    if (token) {
      fetchAllData();
    }
  }, [token]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Login handler
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    if (!username.trim() || !password) {
      setAuthError("Please enter your admin username/email and password.");
      return;
    }

    try {
      setAuthLoading(true);
      const res = await fetch("/api/auth/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Invalid administrator credentials.");
      }

      setToken(data.token);
      setUser(data.user);
      localStorage.setItem("cp_admin_token", data.token);
      localStorage.setItem("cp_admin_user", JSON.stringify(data.user));
      setPassword("");
      showToast(`Welcome back, ${data.user.name}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthLoading(false);
    }
  };

  // Logout handler
  const handleLogout = () => {
    if (token) {
      fetch("/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setUser(null);
    setToken("");
    localStorage.removeItem("cp_admin_token");
    localStorage.removeItem("cp_admin_user");
    setEnquiries([]);
    setFeedback([]);
    setSelectedEnquiry(null);
    showToast("You have been signed out.");
  };

  // Fetch enquiries and feedback
  const fetchAllData = async () => {
    if (!token) return;
    setDataLoading(true);

    // 1. Load Local Enquiries & Feedback from storage
    let localEnquiries: Enquiry[] = [];
    try {
      localEnquiries = JSON.parse(
        localStorage.getItem("cp_user_enquiries") || "[]",
      );
    } catch {}

    let localReviews: FeedbackItem[] = [];
    try {
      localReviews = JSON.parse(
        localStorage.getItem("cp_user_feedback") || "[]",
      );
    } catch {}

    try {
      const headers = { Authorization: `Bearer ${token}` };

      // 1. Fetch Enquiries from API
      let apiEnquiries: Enquiry[] = [];
      try {
        const enqRes = await fetch("/api/admin/enquiries", { headers });
        if (enqRes.status === 401 || enqRes.status === 403) {
          handleLogout();
          return;
        }
        if (enqRes.ok) {
          const text = await enqRes.text();
          try {
            const enqData = JSON.parse(text);
            if (Array.isArray(enqData.items) && enqData.items.length > 0) {
              apiEnquiries = enqData.items;
            }
          } catch {}
        }
      } catch {}

      const baseEnquiries =
        apiEnquiries.length > 0 ? apiEnquiries : defaultEnquiryItems;
      const mergedEnquiries = [
        ...localEnquiries,
        ...baseEnquiries.filter(
          (b) => !localEnquiries.some((l) => l.id === b.id),
        ),
      ];
      setEnquiries(mergedEnquiries);

      // 2. Fetch Feedback from API
      let apiReviews: FeedbackItem[] = [];
      try {
        const fbRes = await fetch("/api/admin/feedback", { headers });
        if (fbRes.ok) {
          const text = await fbRes.text();
          try {
            const fbData = JSON.parse(text);
            if (Array.isArray(fbData.items) && fbData.items.length > 0) {
              apiReviews = fbData.items;
            }
          } catch {}
        }
      } catch {}

      const baseReviews = apiReviews.length > 0 ? apiReviews : defaultFeedbackItems;
      const mergedFeedback = [
        ...localReviews,
        ...baseReviews.filter(
          (b) => !localReviews.some((l) => l.id === b.id),
        ),
      ];
      setFeedback(mergedFeedback);
    } catch (err) {
      console.error("Failed to load admin data:", err);
    } finally {
      setDataLoading(false);
    }
  };

  // Status update handler (New / Pending / In Progress / Completed / Rejected)
  const handleStatusChange = async (
    enquiryId: string,
    newStatus: EnquiryStatus,
  ) => {
    setUpdatingStatusId(enquiryId);
    const previousEnquiry = enquiries.find((item) => item.id === enquiryId);
    const previousStatus = previousEnquiry?.status;

    // 1. Immediately update state in UI
    setEnquiries((prev) =>
      prev.map((item) =>
        item.id === enquiryId ? { ...item, status: newStatus } : item,
      ),
    );

    if (selectedEnquiry && selectedEnquiry.id === enquiryId) {
      setSelectedEnquiry((prev) => (prev ? { ...prev, status: newStatus } : null));
    }

    // 2. Persist updated status in local storage
    try {
      const existing: Enquiry[] = JSON.parse(
        localStorage.getItem("cp_user_enquiries") || "[]",
      );
      const isExisting = existing.some((item) => item.id === enquiryId);
      const updatedList = isExisting
        ? existing.map((item) =>
            item.id === enquiryId ? { ...item, status: newStatus } : item,
          )
        : [
            ...existing,
            ...enquiries
              .filter((e) => e.id === enquiryId)
              .map((e) => ({ ...e, status: newStatus })),
          ];
      localStorage.setItem("cp_user_enquiries", JSON.stringify(updatedList));
    } catch {}

    // 3. Sync with backend API safely
    if (token) {
      try {
        const res = await fetch(`/api/admin/enquiries/${enquiryId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: newStatus }),
        });

        if (res.status === 401 || res.status === 403) {
          handleLogout();
          setUpdatingStatusId(null);
          return;
        }

        if (!res.ok) {
          if (previousStatus) {
            setEnquiries((prev) =>
              prev.map((item) =>
                item.id === enquiryId ? { ...item, status: previousStatus } : item,
              ),
            );
          }
          showToast(`Failed to update status for #${enquiryId}`);
          setUpdatingStatusId(null);
          return;
        }
      } catch {
        // Backend offline: preserved locally in localStorage
      }
    }

    showToast(`Status updated to "${newStatus}" for #${enquiryId}`);
    setUpdatingStatusId(null);
  };

  // Delete enquiry handler
  const handleDeleteEnquiry = async (enquiryId: string) => {
    if (
      !window.confirm(
        `Are you sure you want to delete enquiry #${enquiryId}? This action cannot be undone.`,
      )
    ) {
      return;
    }

    // 1. Immediately remove from local UI state
    setEnquiries((prev) => prev.filter((item) => item.id !== enquiryId));
    if (selectedEnquiry && selectedEnquiry.id === enquiryId) {
      setSelectedEnquiry(null);
    }

    // 2. Remove from local storage
    try {
      const existing: Enquiry[] = JSON.parse(
        localStorage.getItem("cp_user_enquiries") || "[]",
      );
      localStorage.setItem(
        "cp_user_enquiries",
        JSON.stringify(existing.filter((item) => item.id !== enquiryId)),
      );
    } catch {}

    showToast(`Enquiry #${enquiryId} deleted successfully.`);

    // 3. Send DELETE request to backend if authenticated
    if (token) {
      try {
        await fetch(`/api/admin/enquiries/${enquiryId}`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
      } catch {
        // Backend offline or non-JSON: deletion already committed locally
      }
    }
  };

  // CSV Export handler (Generates RFC-4180 CSV with UTF-8 BOM & formula neutralization)
  const handleExport = (
    type: "enquiries" | "feedback",
    verticalScope?: "sales" | "service" | "installation" | "legacy" | "all",
  ) => {
    function downloadCSV(csvContent: string, filename: string) {
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(downloadUrl);
      document.body.removeChild(a);
      showToast(
        `${type === "enquiries" ? "Enquiries" : "Feedback"} CSV downloaded successfully!`,
      );
    }

    const csvCell = (val: unknown) => {
      let str = val === null || val === undefined ? "" : String(val);
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };

    const resolvedScope =
      verticalScope ||
      (activeTab === "sales" || activeTab === "service" || activeTab === "installation"
        ? activeTab
        : activeTab === "enquiries" && legacyOnly
          ? "legacy"
          : "all");

    const filePrefix =
      type === "feedback"
        ? "feedback"
        : resolvedScope === "all"
          ? "enquiries"
          : `${resolvedScope}-enquiries`;
    const filename = `consumer-point-${filePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;

    if (type === "enquiries") {
      const exportItems = enquiries.filter((item) => {
        if (resolvedScope === "legacy") return !item.vertical;
        if (resolvedScope === "sales" || resolvedScope === "service" || resolvedScope === "installation") {
          return item.vertical === resolvedScope;
        }
        return true;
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
      const rows = exportItems.map((e) => [
        csvCell(e.id),
        csvCell(e.vertical || "legacy"),
        csvCell(new Date(e.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })),
        csvCell(e.status),
        csvCell(e.name),
        csvCell(e.phone),
        csvCell(e.email || ""),
        csvCell(e.service),
        csvCell(e.brandModel || ""),
        csvCell(e.deliveryStatus || ""),
        csvCell(e.pincode || ""),
        csvCell(e.city || ""),
        csvCell(e.address || ""),
        csvCell(e.message || ""),
      ]);
      const csv =
        "\uFEFF" +
        [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
      downloadCSV(csv, filename);
    } else {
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
        csvCell(f.id),
        csvCell(new Date(f.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })),
        csvCell(f.name),
        csvCell(f.rating),
        csvCell(f.service),
        csvCell(f.comment),
        csvCell(f.status || "published"),
        csvCell(f.verified ? "Yes" : "No"),
      ]);
      const csv =
        "\uFEFF" +
        [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
      downloadCSV(csv, filename);
    }
  };

  // Vertical-partitioned enquiry lists (based strictly on persisted vertical field)
  const salesEnquiries = useMemo(
    () => enquiries.filter((e) => e.vertical === "sales"),
    [enquiries],
  );
  const serviceEnquiries = useMemo(
    () => enquiries.filter((e) => e.vertical === "service"),
    [enquiries],
  );
  const installationEnquiries = useMemo(
    () => enquiries.filter((e) => e.vertical === "installation"),
    [enquiries],
  );
  const legacyEnquiries = useMemo(
    () => enquiries.filter((e) => !e.vertical),
    [enquiries],
  );

  const sectionEnquiries = useMemo(() => {
    if (activeTab === "sales") return salesEnquiries;
    if (activeTab === "service") return serviceEnquiries;
    if (activeTab === "installation") return installationEnquiries;
    if (activeTab === "enquiries" && legacyOnly) return legacyEnquiries;
    return enquiries;
  }, [
    activeTab,
    legacyOnly,
    enquiries,
    salesEnquiries,
    serviceEnquiries,
    installationEnquiries,
    legacyEnquiries,
  ]);

  // Filtered Enquiries for active vertical/section
  const filteredEnquiries = useMemo(() => {
    return sectionEnquiries.filter((item) => {
      // Search query (name, phone, id, email, service, pincode)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const digitsQ = q.replace(/\D/g, "");
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesPhone = digitsQ
          ? item.phone.replace(/\D/g, "").includes(digitsQ)
          : false;
        const matchesId = item.id.toLowerCase().includes(q);
        const matchesEmail = (item.email || "").toLowerCase().includes(q);
        const matchesService = item.service.toLowerCase().includes(q);
        const matchesPin = (item.pincode || "").includes(q);
        if (
          !matchesName &&
          !matchesPhone &&
          !matchesId &&
          !matchesEmail &&
          !matchesService &&
          !matchesPin
        ) {
          return false;
        }
      }

      // Status filter
      if (statusFilter !== "all" && item.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }

      // Service filter
      if (serviceFilter !== "all") {
        const s = serviceFilter.toLowerCase();
        if (
          !item.service.toLowerCase().includes(s) &&
          item.kind.toLowerCase() !== s
        ) {
          return false;
        }
      }

      // Date filter
      if (dateFilter.trim()) {
        if (item.createdAt.slice(0, 10) !== dateFilter.trim()) {
          return false;
        }
      }

      return true;
    });
  }, [sectionEnquiries, searchQuery, statusFilter, serviceFilter, dateFilter]);

  // Filtered Feedback
  const filteredFeedback = useMemo(() => {
    if (feedbackRatingFilter === "all") return feedback;
    const target = Number(feedbackRatingFilter);
    return feedback.filter((f) => f.rating === target);
  }, [feedback, feedbackRatingFilter]);

  // Metric counts for active enquiry section
  const newCount = sectionEnquiries.filter((e) => e.status === "New").length;
  const pendingCount = sectionEnquiries.filter((e) => e.status === "Pending").length;
  const inProgressCount = sectionEnquiries.filter((e) => e.status === "In Progress").length;
  const completedCount = sectionEnquiries.filter((e) => e.status === "Completed").length;
  const rejectedCount = sectionEnquiries.filter((e) => e.status === "Rejected").length;

  const averageFeedbackRating = useMemo(() => {
    if (feedback.length === 0) return 5.0;
    const sum = feedback.reduce((acc, f) => acc + f.rating, 0);
    return (sum / feedback.length).toFixed(1);
  }, [feedback]);

  // ---------------------------------------------------------------------------
  // RENDER: LOGIN VIEW (If not authenticated)
  // ---------------------------------------------------------------------------
  if (!user || !token) {
    return (
      <div className="admin-portal-login-wrap">
        <SEO
          title="Admin Login - Consumer Point"
          description="Authorized Consumer Point enquiry and feedback portal."
          canonicalPath="/admin"
          noindex={true}
        />
        <div className="admin-login-card">
          <div className="admin-login-header">
            <div className="admin-badge-icon">
              <Shield size={36} className="text-blue-600" />
            </div>
            <h2>Consumer Point Admin</h2>
            <p>Customer Enquiry & Feedback Management Portal</p>
          </div>

          {authError && (
            <div className="admin-alert-error" role="alert">
              <AlertCircle size={18} />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="admin-login-form">
            <div className="admin-form-group">
              <label htmlFor="admin-username">Username or Email</label>
              <input
                id="admin-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                autoComplete="username"
                required
                className="admin-input"
              />
            </div>

            <div className="admin-form-group">
              <label htmlFor="admin-password">Password</label>
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                autoComplete="current-password"
                required
                className="admin-input"
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="admin-btn-primary w-full"
            >
              {authLoading ? (
                <>
                  <RefreshCw size={18} className="animate-spin" />
                  Verifying Credentials...
                </>
              ) : (
                <>
                  <Shield size={18} />
                  Sign In to Admin Dashboard
                </>
              )}
            </button>
          </form>

          <div className="admin-login-hint text-center mt-4">
            <p className="text-sm text-gray-500">
              Authorized Personnel Only &bull; Protected by JWT Bearer Authentication
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // RENDER: MAIN ADMIN DASHBOARD
  // ---------------------------------------------------------------------------
  return (
    <div className="admin-portal-container">
      <SEO
        title="Admin Dashboard - Consumer Point"
        description="Consumer Point customer enquiries and feedback management."
        canonicalPath="/admin"
        noindex={true}
      />

      {/* Top Notification Toast */}
      {toastMessage && (
        <div className="admin-notification-toast">
          <CheckCircle2 size={18} className="text-green-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Topbar */}
      <header className="admin-topbar">
        <div className="admin-topbar-inner container">
          <div className="admin-brand-tag">
            <Shield size={22} className="text-blue-500" />
            <div className="admin-brand-info">
              <h1>Consumer Point</h1>
              <span className="text-sm text-gray-400">
                Customer Enquiry Management
              </span>
            </div>
          </div>

          <div className="admin-topbar-actions">
            <div className="admin-user-pill">
              <span className="user-dot"></span>
              <span className="user-name">{user.name}</span>
            </div>

            <button
              onClick={fetchAllData}
              disabled={dataLoading}
              className="admin-btn-secondary"
              title="Refresh Data"
            >
              <RefreshCw
                size={16}
                className={dataLoading ? "animate-spin" : ""}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              onClick={() =>
                handleExport(activeTab === "feedback" ? "feedback" : "enquiries")
              }
              className="admin-btn-secondary"
              title={`Export ${
                activeTab === "feedback"
                  ? "Feedback"
                  : activeTab === "sales"
                    ? "Sales Enquiries"
                    : activeTab === "service"
                      ? "Service Enquiries"
                      : activeTab === "installation"
                        ? "Installation Enquiries"
                        : legacyOnly
                          ? "Legacy Enquiries"
                          : "All Enquiries"
              } to CSV`}
            >
              <Download size={16} />
              <span>Export CSV</span>
            </button>

            <button
              onClick={handleLogout}
              className="admin-btn-logout"
              title="Log Out"
            >
              <LogOut size={16} />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="admin-nav-tabs container">
        <button
          className={`admin-tab-btn ${activeTab === "sales" ? "active" : ""}`}
          onClick={() => {
            setActiveTab("sales");
            setLegacyOnly(false);
          }}
        >
          <ShoppingBag size={18} />
          <span>Sales Enquiries</span>
          <span className="admin-badge-counter">{salesEnquiries.length}</span>
        </button>

        <button
          className={`admin-tab-btn ${activeTab === "service" ? "active" : ""}`}
          onClick={() => {
            setActiveTab("service");
            setLegacyOnly(false);
          }}
        >
          <Wrench size={18} />
          <span>Service Enquiries</span>
          <span className="admin-badge-counter">{serviceEnquiries.length}</span>
        </button>

        <button
          className={`admin-tab-btn ${activeTab === "installation" ? "active" : ""}`}
          onClick={() => {
            setActiveTab("installation");
            setLegacyOnly(false);
          }}
        >
          <Settings2 size={18} />
          <span>Installation Enquiries</span>
          <span className="admin-badge-counter">{installationEnquiries.length}</span>
        </button>

        <button
          className={`admin-tab-btn ${activeTab === "enquiries" ? "active" : ""}`}
          onClick={() => setActiveTab("enquiries")}
        >
          <ClipboardList size={18} />
          <span>All / Legacy Enquiries</span>
          <span className="admin-badge-counter">{enquiries.length}</span>
        </button>

        <button
          className={`admin-tab-btn ${activeTab === "feedback" ? "active" : ""}`}
          onClick={() => setActiveTab("feedback")}
        >
          <MessageSquare size={18} />
          <span>Customer Feedback</span>
          <span className="admin-badge-counter">{feedback.length}</span>
        </button>
      </nav>

      <main className="admin-main-content container py-6">
        {/* ================================================================= */}
        {/* VERTICAL & LEGACY ENQUIRY SECTIONS                                */}
        {/* ================================================================= */}
        {activeTab !== "feedback" && (
          <div className="admin-subview">
            {/* Section Header + Per-Vertical Export & Legacy Toggle */}
            <div className="admin-card-panel mb-5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  {activeTab === "sales"
                    ? "Sales Enquiries"
                    : activeTab === "service"
                      ? "Service Enquiries"
                      : activeTab === "installation"
                        ? "Installation Enquiries"
                        : legacyOnly
                          ? "Legacy Enquiries (No Vertical Assigned)"
                          : "All & Legacy Enquiries"}
                </h2>
                <p className="text-sm text-gray-500">
                  {activeTab === "sales"
                    ? `Showing ${salesEnquiries.length} Sales vertical enquiries (Appliance discovery & purchase requests).`
                    : activeTab === "service"
                      ? `Showing ${serviceEnquiries.length} Service vertical enquiries (Repairs & complaints).`
                      : activeTab === "installation"
                        ? `Showing ${installationEnquiries.length} Installation vertical enquiries (Setup, delivery status & site details).`
                        : `Showing ${sectionEnquiries.length} records (${legacyEnquiries.length} legacy records without vertical).`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeTab === "enquiries" && (
                  <button
                    type="button"
                    onClick={() => setLegacyOnly((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition-colors ${
                      legacyOnly
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    {legacyOnly
                      ? `Showing Legacy Only (${legacyEnquiries.length})`
                      : `Filter Legacy Only (${legacyEnquiries.length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleExport("enquiries")}
                  className="admin-btn-export"
                >
                  <Download size={15} />
                  <span>
                    Export{" "}
                    {activeTab === "sales"
                      ? "Sales"
                      : activeTab === "service"
                        ? "Service"
                        : activeTab === "installation"
                          ? "Installation"
                          : legacyOnly
                            ? "Legacy"
                            : "All"}{" "}
                    CSV
                  </span>
                </button>
              </div>
            </div>

            {/* KPI Metric Cards */}
            <div className="admin-kpi-grid mb-6">
              <div className="admin-kpi-card">
                <div className="admin-kpi-icon blue">
                  <ClipboardList size={22} />
                </div>
                <div className="admin-kpi-data">
                  <span className="admin-kpi-label">Section Total</span>
                  <span className="admin-kpi-number">{sectionEnquiries.length}</span>
                  <span className="admin-kpi-sub">New: {newCount} &bull; Rejected: {rejectedCount}</span>
                </div>
              </div>

              <div className="admin-kpi-card">
                <div className="admin-kpi-icon text-amber-600 bg-amber-50">
                  <Clock size={22} />
                </div>
                <div className="admin-kpi-data">
                  <span className="admin-kpi-label">Pending</span>
                  <span className="admin-kpi-number text-amber-600">
                    {pendingCount}
                  </span>
                  <span className="admin-kpi-sub">Needs response</span>
                </div>
              </div>

              <div className="admin-kpi-card">
                <div className="admin-kpi-icon text-blue-600 bg-blue-50">
                  <Sparkles size={22} />
                </div>
                <div className="admin-kpi-data">
                  <span className="admin-kpi-label">In Progress</span>
                  <span className="admin-kpi-number text-blue-600">
                    {inProgressCount}
                  </span>
                  <span className="admin-kpi-sub">Under active service</span>
                </div>
              </div>

              <div className="admin-kpi-card">
                <div className="admin-kpi-icon text-green-600 bg-green-50">
                  <CheckCircle2 size={22} />
                </div>
                <div className="admin-kpi-data">
                  <span className="admin-kpi-label">Completed</span>
                  <span className="admin-kpi-number text-green-600">
                    {completedCount}
                  </span>
                  <span className="admin-kpi-sub">Resolved inquiries</span>
                </div>
              </div>
            </div>

            {/* Search and Filters Bar */}
            <div className="admin-card-panel mb-6 p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Search Input */}
                <div className="admin-search-input-wrap">
                  <Search size={16} />
                  <input
                    type="text"
                    placeholder="Search name, phone, PIN, #ID..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="admin-input"
                  />
                </div>

                {/* Status Filter */}
                <div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="admin-select w-full"
                  >
                    <option value="all">All Statuses</option>
                    <option value="New">New</option>
                    <option value="Pending">Pending</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                </div>

                {/* Service Filter */}
                <div>
                  <select
                    value={serviceFilter}
                    onChange={(e) => setServiceFilter(e.target.value)}
                    className="admin-select w-full"
                  >
                    <option value="all">All Services & Categories</option>
                    <option value="Air Conditioners">Air Conditioners</option>
                    <option value="Refrigerators">Refrigerators</option>
                    <option value="Washing Machines">Washing Machines</option>
                    <option value="Televisions">Televisions</option>
                    <option value="Water Purifiers">Water Purifiers</option>
                    <option value="Kitchen Appliances">Kitchen Appliances</option>
                    <option value="amc">AMC Maintenance</option>
                    <option value="contact">General Contact</option>
                    <option value="partnership">Brand Partnership</option>
                    <option value="career">Technician Application</option>
                  </select>
                </div>

                {/* Date Filter & Clear */}
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="admin-input flex-1"
                    title="Filter by submission date"
                  />
                  {(searchQuery ||
                    statusFilter !== "all" ||
                    serviceFilter !== "all" ||
                    dateFilter) && (
                    <button
                      onClick={() => {
                        setSearchQuery("");
                        setStatusFilter("all");
                        setServiceFilter("all");
                        setDateFilter("");
                      }}
                      className="admin-btn-secondary px-3"
                      title="Clear Filters"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 flex justify-between items-center text-sm text-gray-500">
                <span>
                  Showing {filteredEnquiries.length} of {enquiries.length}{" "}
                  enquiries
                </span>
                <span className="hidden sm:inline">
                  Email notifications via Resend active
                </span>
              </div>
            </div>

            {/* Enquiries Table / Card List */}
            {filteredEnquiries.length === 0 ? (
              <div className="admin-card-panel text-center py-12">
                <ClipboardList
                  size={42}
                  className="mx-auto text-gray-400 mb-3"
                />
                <h3 className="text-lg font-semibold text-gray-700">
                  No enquiries found
                </h3>
                <p className="text-[15px] text-gray-500 max-w-md mx-auto mt-1">
                  {enquiries.length === 0
                    ? "No customer enquiries have been recorded yet. New submissions will appear here automatically."
                    : "No enquiries match your current search and filter criteria."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredEnquiries.map((item) => {
                  const statusColors: Record<EnquiryStatus, string> = {
                    New: "bg-indigo-100 text-indigo-800 border-indigo-300",
                    Pending: "bg-amber-100 text-amber-800 border-amber-300",
                    "In Progress": "bg-blue-100 text-blue-800 border-blue-300",
                    Completed: "bg-green-100 text-green-800 border-green-300",
                    Rejected: "bg-red-100 text-red-800 border-red-300",
                  };

                  const cleanPhone = item.phone.replace(/\D/g, "");

                  return (
                    <div
                      key={item.id}
                      className="admin-card-panel p-4 hover:shadow-md transition-shadow border-l-4"
                      style={{
                        borderLeftColor:
                          item.status === "New"
                            ? "#6366f1"
                            : item.status === "Pending"
                              ? "#f59e0b"
                              : item.status === "In Progress"
                                ? "#3b82f6"
                                : item.status === "Rejected"
                                  ? "#ef4444"
                                  : "#10b981",
                      }}
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        {/* Reference, Date & Status */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-sm text-gray-900 bg-gray-100 px-2.5 py-1 rounded">
                            #{item.id}
                          </span>
                          <span className="text-sm font-semibold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {item.vertical || "legacy"}
                          </span>
                          <span className="text-sm text-gray-500 flex items-center gap-1">
                            <Clock size={13} />
                            {new Date(item.createdAt).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </span>
                          <span className="admin-category-pill">
                            {item.service}
                          </span>
                        </div>

                        {/* Status Dropdown Selector */}
                        <div className="flex items-center gap-2">
                          <label className="text-sm font-medium text-gray-600 hidden sm:inline">
                            Status:
                          </label>
                          <select
                            value={item.status}
                            disabled={updatingStatusId === item.id}
                            onChange={(e) =>
                              handleStatusChange(
                                item.id,
                                e.target.value as EnquiryStatus,
                              )
                            }
                            className={`text-sm font-semibold px-2.5 py-1 rounded-md border focus:ring-2 focus:outline-none ${statusColors[item.status] || statusColors.Pending}`}
                          >
                            <option value="New">New</option>
                            <option value="Pending">Pending</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                            <option value="Rejected">Rejected</option>
                          </select>
                        </div>
                      </div>

                      {/* Customer Details Row */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-3 pt-3 border-t border-gray-100">
                        {/* Customer Info */}
                        <div>
                          <div className="font-semibold text-base text-gray-900">
                            {item.name}
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <a
                              href={`tel:${item.phone}`}
                              className="text-[15px] font-medium text-blue-600 hover:underline flex items-center gap-1"
                            >
                              <Phone size={14} />
                              {item.phone}
                            </a>
                            <a
                              href={`https://wa.me/${cleanPhone}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-green-700 bg-green-50 hover:bg-green-100 border border-green-200 px-2 py-0.5 rounded flex items-center gap-1"
                              title="Chat on WhatsApp"
                            >
                              <MessageCircle size={13} />
                              WhatsApp
                            </a>
                          </div>
                          {item.email && (
                            <a
                              href={`mailto:${item.email}`}
                              className="text-sm text-gray-600 hover:text-blue-600 flex items-center gap-1 mt-1"
                            >
                              <Mail size={13} />
                              {item.email}
                            </a>
                          )}
                        </div>

                        {/* Location / PIN / Brand */}
                        <div className="text-[15px] text-gray-600">
                          {(item.city || item.pincode || item.address) && (
                            <div className="flex items-start gap-1">
                              <MapPin size={15} className="mt-0.5 text-gray-400 shrink-0" />
                              <span>
                                {[item.address, item.city, item.pincode ? `PIN: ${item.pincode}` : ""]
                                  .filter(Boolean)
                                  .join(", ")}
                              </span>
                            </div>
                          )}
                          {item.brandModel && (
                            <div className="text-sm text-gray-500 mt-1">
                              Brand/Model: <strong className="text-gray-700">{item.brandModel}</strong>
                            </div>
                          )}
                          {item.deliveryStatus && (
                            <div className="text-sm text-gray-500 mt-1">
                              Delivery: <strong className="text-indigo-700">{item.deliveryStatus}</strong>
                            </div>
                          )}
                        </div>

                        {/* Customer Message & Action */}
                        <div className="flex flex-col justify-between">
                          {item.message ? (
                            <p className="text-[15px] text-gray-700 bg-gray-50 p-2 rounded border border-gray-200 line-clamp-2">
                              "{item.message}"
                            </p>
                          ) : (
                            <span className="text-[15px] text-gray-400 italic">
                              No customer message attached
                            </span>
                          )}

                          <div className="mt-2 flex items-center justify-end gap-3">
                            <button
                              onClick={() => setSelectedEnquiry(item)}
                              className="text-sm text-blue-600 hover:text-blue-800 font-semibold inline-flex items-center gap-1"
                            >
                              <Eye size={14} />
                              View Full Details
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteEnquiry(item.id)}
                              className="text-sm text-red-600 hover:text-red-800 hover:bg-red-50 px-2 py-0.5 rounded font-medium inline-flex items-center gap-1 transition-colors"
                              title={`Delete Enquiry #${item.id}`}
                            >
                              <Trash2 size={13} />
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: CUSTOMER FEEDBACK */}
        {/* ================================================================= */}
        {activeTab === "feedback" && (
          <div className="admin-subview">
            {/* KPI Metric Cards */}
            <div className="admin-kpi-grid mb-6">
              <div className="admin-kpi-card">
                <div className="admin-kpi-icon blue">
                  <MessageSquare size={22} />
                </div>
                <div className="admin-kpi-data">
                  <span className="admin-kpi-label">Total Reviews</span>
                  <span className="admin-kpi-number">{feedback.length}</span>
                  <span className="admin-kpi-sub">Customer submissions</span>
                </div>
              </div>

              <div className="admin-kpi-card">
                <div className="admin-kpi-icon text-amber-500 bg-amber-50">
                  <Star size={22} className="fill-amber-400" />
                </div>
                <div className="admin-kpi-data">
                  <span className="admin-kpi-label">Average Score</span>
                  <span className="admin-kpi-number text-amber-600">
                    {averageFeedbackRating} / 5.0
                  </span>
                  <span className="admin-kpi-sub">Customer rating</span>
                </div>
              </div>

              <div className="admin-kpi-card">
                <div className="admin-kpi-icon text-green-600 bg-green-50">
                  <CheckCircle2 size={22} />
                </div>
                <div className="admin-kpi-data">
                  <span className="admin-kpi-label">5-Star Reviews</span>
                  <span className="admin-kpi-number text-green-600">
                    {feedback.filter((f) => f.rating === 5).length}
                  </span>
                  <span className="admin-kpi-sub">Top satisfaction</span>
                </div>
              </div>

              <div className="admin-kpi-card">
                <div className="admin-kpi-icon text-purple-600 bg-purple-50">
                  <Download size={22} />
                </div>
                <div className="admin-kpi-data">
                  <span className="admin-kpi-label">Export Data</span>
                  <button
                    onClick={() => handleExport("feedback")}
                    className="text-sm font-semibold text-blue-600 hover:underline mt-1 block"
                  >
                    Download CSV
                  </button>
                  <span className="admin-kpi-sub">CSV format</span>
                </div>
              </div>
            </div>

            {/* Rating Filter Bar */}
            <div className="admin-card-panel mb-6 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="text-[15px] font-medium text-gray-700">
                  Filter by Rating:
                </label>
                <select
                  value={feedbackRatingFilter}
                  onChange={(e) => setFeedbackRatingFilter(e.target.value)}
                  className="admin-select"
                >
                  <option value="all">All Ratings (1 - 5 Stars)</option>
                  <option value="5">5 Stars Only</option>
                  <option value="4">4 Stars Only</option>
                  <option value="3">3 Stars Only</option>
                  <option value="2">2 Stars Only</option>
                  <option value="1">1 Star Only</option>
                </select>
              </div>

              <span className="text-sm text-gray-500">
                Showing {filteredFeedback.length} reviews
              </span>
            </div>

            {/* Feedback Cards List */}
            {filteredFeedback.length === 0 ? (
              <div className="admin-card-panel text-center py-12">
                <MessageSquare
                  size={42}
                  className="mx-auto text-gray-400 mb-3"
                />
                <h3 className="text-lg font-semibold text-gray-700">
                  No feedback reviews found
                </h3>
                <p className="text-[15px] text-gray-500 max-w-md mx-auto mt-1">
                  Customer feedback submitted through the /feedback page will automatically appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredFeedback.map((f) => (
                  <div key={f.id} className="admin-card-panel p-5">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-bold text-sm flex items-center justify-center">
                          {f.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <h4 className="font-semibold text-base text-gray-900 leading-tight">
                            {f.name}
                          </h4>
                          <span className="text-sm text-gray-500">
                            {new Date(f.createdAt).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                        </div>
                      </div>

                      {f.verified && (
                        <span className="text-sm text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                          <CheckCircle2 size={12} />
                          Verified
                        </span>
                      )}
                    </div>

                    {/* Star Rating & Service */}
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            size={16}
                            className={
                              star <= f.rating
                                ? "text-amber-400 fill-amber-400"
                                : "text-gray-300"
                            }
                          />
                        ))}
                      </div>
                      <span className="text-sm font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                        {f.service}
                      </span>
                    </div>

                    {/* Review text */}
                    <p className="text-[15px] text-gray-700 bg-gray-50 p-3 rounded-lg border border-gray-100">
                      "{f.comment}"
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* =================================================================== */}
      {/* CUSTOMER ENQUIRY DETAILS MODAL (Feature 4) */}
      {/* =================================================================== */}
      {selectedEnquiry && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-gray-200">
            {/* Modal Header */}
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50 rounded-t-xl">
              <div>
                <span className="text-sm font-mono font-bold text-gray-500">
                  ENQUIRY REFERENCE
                </span>
                <h3 className="text-lg font-bold text-gray-900">
                  #{selectedEnquiry.id}
                </h3>
              </div>
              <button
                onClick={() => setSelectedEnquiry(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5">
              {/* Status Update Banner */}
              <div className="bg-gray-50 p-3.5 rounded-lg border border-gray-200 flex items-center justify-between">
                <div>
                  <span className="text-sm text-gray-500 font-medium block">
                    Current Enquiry Status
                  </span>
                  <span className="font-bold text-[15px] text-gray-900">
                    {selectedEnquiry.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedEnquiry.status}
                    onChange={(e) =>
                      handleStatusChange(
                        selectedEnquiry.id,
                        e.target.value as
                          | "Pending"
                          | "In Progress"
                          | "Completed",
                      )
                    }
                    className="text-sm font-semibold px-3 py-1.5 rounded-md border border-gray-300 bg-white"
                  >
                    <option value="Pending">Pending</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
              </div>

              {/* Customer Contact Details */}
              <div>
                <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-2">
                  Customer Contact Information
                </h4>
                <div className="space-y-2 text-[15px] bg-gray-50 p-4 rounded-lg border border-gray-200">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Full Name:</span>
                    <strong className="text-gray-900">{selectedEnquiry.name}</strong>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-500">Mobile Number:</span>
                    <div className="flex items-center gap-2">
                      <a
                        href={`tel:${selectedEnquiry.phone}`}
                        className="font-bold text-blue-600 hover:underline"
                      >
                        {selectedEnquiry.phone}
                      </a>
                      <a
                        href={`https://wa.me/${selectedEnquiry.phone.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm bg-green-100 text-green-800 px-2 py-0.5 rounded font-medium"
                      >
                        WhatsApp
                      </a>
                    </div>
                  </div>
                  {selectedEnquiry.email && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Email Address:</span>
                      <a
                        href={`mailto:${selectedEnquiry.email}`}
                        className="text-blue-600 hover:underline font-medium"
                      >
                        {selectedEnquiry.email}
                      </a>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-gray-500">Submission Date:</span>
                    <span className="text-gray-800 font-medium">
                      {new Date(selectedEnquiry.createdAt).toLocaleString(
                        "en-IN",
                        {
                          timeZone: "Asia/Kolkata",
                          dateStyle: "medium",
                          timeStyle: "short",
                        },
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Service & Location Details */}
              <div>
                <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-2">
                  Service & Location Details
                </h4>
                <div className="space-y-2 text-[15px] bg-gray-50 p-4 rounded-lg border border-gray-200">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Vertical:</span>
                    <span className="uppercase font-semibold text-gray-800">
                      {selectedEnquiry.vertical || "legacy"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Service / Category:</span>
                    <strong className="text-blue-700">
                      {selectedEnquiry.service}
                    </strong>
                  </div>
                  {selectedEnquiry.brandModel && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Brand / Model:</span>
                      <span className="text-gray-900 font-medium">
                        {selectedEnquiry.brandModel}
                      </span>
                    </div>
                  )}
                  {selectedEnquiry.deliveryStatus && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Delivery Status:</span>
                      <span className="text-indigo-700 font-semibold">
                        {selectedEnquiry.deliveryStatus}
                      </span>
                    </div>
                  )}
                  {selectedEnquiry.pincode && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">PIN Code:</span>
                      <span className="font-mono font-bold text-gray-900">
                        {selectedEnquiry.pincode}
                      </span>
                    </div>
                  )}
                  {selectedEnquiry.city && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">City / District:</span>
                      <span className="text-gray-900">{selectedEnquiry.city}</span>
                    </div>
                  )}
                  {selectedEnquiry.address && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Full Address:</span>
                      <span className="text-gray-900 text-right max-w-[60%]">
                        {selectedEnquiry.address}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Customer Message */}
              {selectedEnquiry.message && (
                <div>
                  <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-2">
                    Customer Message / Problem Description
                  </h4>
                  <div className="p-4 bg-blue-50/50 rounded-lg border border-blue-100 text-[15px] text-gray-800 whitespace-pre-wrap">
                    {selectedEnquiry.message}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex gap-3 pt-3">
                <a
                  href={`https://wa.me/${selectedEnquiry.phone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2.5 px-4 rounded-lg bg-green-600 hover:bg-green-700 text-white font-semibold text-center text-[15px] flex items-center justify-center gap-2"
                >
                  <MessageCircle size={16} />
                  Open in WhatsApp
                </a>
                <a
                  href={`tel:${selectedEnquiry.phone}`}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-center text-[15px] flex items-center justify-center gap-2"
                >
                  <Phone size={16} />
                  Call Customer
                </a>
              </div>

              {/* Delete button inside details modal */}
              <div className="pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => handleDeleteEnquiry(selectedEnquiry.id)}
                  className="w-full py-2 px-4 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-semibold text-[15px] flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Trash2 size={14} />
                  Delete This Enquiry Record
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

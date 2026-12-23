import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Search, MessageCircle, Phone, CheckCircle2, AlertCircle } from "lucide-react";
import { useBusiness } from "../config";
import { getWhatsAppUrl } from "../utils/whatsapp";

export default function ServiceTrackingCard({
  mode = "service",
}: {
  mode?: "service" | "installation";
}) {
  const business = useBusiness();
  const [referenceId, setReferenceId] = useState("");
  const [phoneLast4, setPhoneLast4] = useState("");
  const [error, setError] = useState("");
  const [readyRef, setReadyRef] = useState("");

  const label = mode === "installation" ? "Installation" : "Service";

  function handleTrack(e: FormEvent) {
    e.preventDefault();
    const cleaned = referenceId.trim().toUpperCase();
    if (!/^(CP-[A-Z0-9]{6,16}|JOB-\d{4}-[A-Z0-9]{3,12})$/.test(cleaned)) {
      setError("Enter a valid reference ID (e.g. CP-A1B2C3D4E5F6 or JOB-2026-001).");
      setReadyRef("");
      return;
    }
    setError("");
    setReadyRef(cleaned);
  }

  const trackingMessage = readyRef
    ? `Hello Consumer Point, I would like to check the status of my ${label.toLowerCase()} request. Reference ID: ${readyRef}${
        phoneLast4.trim() ? ` (Mobile ending in ${phoneLast4.trim().slice(-4)})` : ""
      }.`
    : "";

  return (
    <div className="tracking-card">
      <div className="tracking-card-header">
        <span className="tracking-badge">REQUEST STATUS</span>
        <h3>Track Your {label} Request</h3>
        <p>
          Enter the reference ID shown after submitting your enquiry (such as{" "}
          <code>CP-...</code> or <code>JOB-...</code>) to check live technician assignment
          and visit status with our support desk.
        </p>
      </div>

      <form onSubmit={handleTrack} className="tracking-form">
        <div className="tracking-input-row">
          <div className="tracking-field">
            <label htmlFor={`track-ref-${mode}`}>Reference ID *</label>
            <input
              id={`track-ref-${mode}`}
              type="text"
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
              placeholder="e.g. CP-A1B2C3D4E5F6 or JOB-2026-001"
              maxLength={32}
              required
            />
          </div>
          <div className="tracking-field tracking-field-sm">
            <label htmlFor={`track-phone-${mode}`}>Mobile Last 4 Digits (Optional)</label>
            <input
              id={`track-phone-${mode}`}
              type="text"
              inputMode="numeric"
              value={phoneLast4}
              onChange={(e) => setPhoneLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="e.g. 3934"
              maxLength={4}
            />
          </div>
          <button type="submit" className="button button-primary tracking-submit-btn">
            <Search size={16} />
            <span>Prepare Status Check</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="tracking-feedback is-error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {readyRef && (
        <div className="tracking-feedback is-ready">
          <div className="tracking-ready-title">
            <CheckCircle2 size={17} />
            <span>
              Status check ready for <strong>{readyRef}</strong>
            </span>
          </div>
          <p className="tracking-ready-desc">
            For customer privacy, live job details are verified directly with our coordination desk
            using your reference ID and registered mobile number.
          </p>
          <div className="tracking-actions">
            <a
              href={getWhatsAppUrl(trackingMessage, business.whatsapp)}
              target="_blank"
              rel="noopener noreferrer"
              className="button button-primary"
            >
              <MessageCircle size={16} />
              <span>Track via WhatsApp</span>
            </a>
            {business.phone && (
              <a href={`tel:${business.phone}`} className="button button-secondary">
                <Phone size={16} />
                <span>Call {business.phone}</span>
              </a>
            )}
            <Link to="/contact" className="button button-secondary">
              Contact Support
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}


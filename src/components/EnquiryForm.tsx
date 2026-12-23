import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  CheckCircle2,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
} from "lucide-react";
import { formatEnquiryForWhatsApp, getWhatsAppUrl } from "../utils/whatsapp";
import {
  applianceCategories,
  businessTypes,
  deliveryStatuses,
  enquiryTypes,
  indiaToday,
  partnershipServices,
  planNames,
  validateEnquiry,
  volumes,
  type EnquiryData,
  type EnquiryKind,
  type EnquiryVertical,
} from "../../shared/validation.mjs";

type FieldOptions = {
  required?: boolean;
  optional?: boolean;
  type?: string;
  options?: string[];
  placeholder?: string;
  hint?: string;
  full?: boolean;
  min?: string;
  maxLength?: number;
  autoComplete?: string;
};
type FieldProps = FieldOptions & {
  name: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
};

function Field({
  name,
  label,
  value,
  error,
  onChange,
  required,
  optional,
  type = "text",
  options,
  placeholder,
  hint,
  full,
  min,
  maxLength,
  autoComplete,
}: FieldProps) {
  const common = {
    id: name,
    name,
    value,
    required,
    "aria-required": required,
    "aria-invalid": Boolean(error),
    "aria-describedby": error
      ? `${name}-error`
      : hint
        ? `${name}-hint`
        : undefined,
    className: "form-control",
  };
  return (
    <div className={`field ${full ? "field-full" : ""}`}>
      <label className="field-label" htmlFor={name}>
        {label}
        {required && <span className="required">*</span>}
        {optional && <span className="field-optional">(optional)</span>}
      </label>
      {type === "textarea" ? (
        <textarea
          {...common}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          maxLength={maxLength ?? 3000}
          rows={4}
        />
      ) : options ? (
        <select {...common} onChange={(event) => onChange(event.target.value)}>
          <option value="">Select an option</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...common}
          type={type}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          min={min}
          maxLength={maxLength ?? 150}
          autoComplete={autoComplete}
          inputMode={
            type === "tel" ? "tel" : name === "pin" ? "numeric" : undefined
          }
        />
      )}
      {error && (
        <p className="field-error" id={`${name}-error`}>
          {error}
        </p>
      )}
      {hint && !error && (
        <p className="field-hint" id={`${name}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

function initialData(
  kind: EnquiryKind,
  params: URLSearchParams,
  vertical?: EnquiryVertical,
): EnquiryData {
  const base = { name: "", phone: "", email: "", consent: false };
  const category = applianceCategories.includes(params.get("category") || "")
    ? params.get("category") || ""
    : "";
  if (kind === "service")
    return {
      ...base,
      ...(vertical ? { vertical } : {}),
      city: "",
      pin: "",
      address: "",
      ...(vertical === "installation" ? { deliveryStatus: "" } : {}),
      category,
      brandModel: "",
      message:
        vertical === "installation" || params.get("type") === "Installation"
          ? ""
          : "",
      preferredDate: "",
      contactMethod: "Phone",
    };
  if (kind === "amc")
    return {
      ...base,
      city: "",
      pin: "",
      category: "",
      plan: planNames.includes(params.get("plan") || "")
        ? params.get("plan") || ""
        : "",
      applianceCount: "1",
      message: "",
      contactMethod: "Phone",
    };
  if (kind === "partnership")
    return {
      ...base,
      company: "",
      businessType: "",
      requiredServices: [],
      territories: "",
      volume: "",
      message: "",
    };
  return {
    ...base,
    ...(vertical ? { vertical } : {}),
    enquiryType:
      vertical === "sales"
        ? "Product Enquiry"
        : enquiryTypes.includes(params.get("type") || "")
          ? params.get("type") || ""
          : "General Enquiry",
    category,
    brandModel: "",
    message: category
      ? `I would like to enquire about ${category.toLowerCase()}.`
      : "",
  };
}

const submitLabels: Record<EnquiryKind, string> = {
  contact: "Send Enquiry",
  service: "Submit Service Request",
  amc: "Request an AMC Proposal",
  partnership: "Send Partnership Enquiry",
};

export default function EnquiryForm({
  kind = "contact",
  vertical,
}: {
  kind?: EnquiryKind;
  vertical?: EnquiryVertical;
}) {
  const [params] = useSearchParams();
  const queryString = params.toString();
  const [values, setValues] = useState<EnquiryData>(() =>
    initialData(kind, params, vertical),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const [reference, setReference] = useState("");
  const [allocatedJobId, setAllocatedJobId] = useState("");
  const [waLink, setWaLink] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const token = useRef({ value: "", obtained: 0 });
  const submittingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  async function loadToken() {
    try {
      const response = await fetch("/api/form-token");
      if (!response.ok) throw new Error();
      const text = await response.text();
      const data = JSON.parse(text);
      if (data.token) {
        token.current = { value: data.token, obtained: Date.now() };
        return token.current;
      }
    } catch {
      // Backend token endpoint not reachable (static host or offline)
      token.current = {
        value: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        obtained: Date.now(),
      };
    }
    return token.current;
  }

  useEffect(() => {
    loadToken().catch(() => {});
  }, []);
  useEffect(() => {
    setValues((previous) => {
      const fresh = initialData(kind, new URLSearchParams(queryString), vertical);
      return {
        ...previous,
        ...(vertical ? { vertical } : {}),
        ...(fresh.category ? { category: fresh.category } : {}),
        ...(kind === "contact" ? { enquiryType: fresh.enquiryType } : {}),
        ...(kind === "amc" && fresh.plan ? { plan: fresh.plan } : {}),
        ...(kind === "service" && fresh.message
          ? { message: fresh.message }
          : {}),
      };
    });
  }, [queryString, kind, vertical]);

  function update(name: string, value: string | boolean | string[]) {
    setValues((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => {
      const next = { ...previous };
      delete next[name];
      return next;
    });
  }

  function field(name: string, label: string, options: FieldOptions = {}) {
    return (
      <Field
        key={name}
        name={name}
        label={label}
        value={String(values[name] ?? "")}
        error={errors[name]}
        onChange={(value) => update(name, value)}
        {...options}
      />
    );
  }

  function focusError(fieldErrors: Record<string, string>) {
    const name = Object.keys(fieldErrors)[0];
    formRef.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading || submittingRef.current) return;
    setFormError("");
    const validation = validateEnquiry(kind, values);
    if (!validation.success) {
      setErrors(validation.errors);
      focusError(validation.errors);
      return;
    }
    submittingRef.current = true;
    setLoading(true);
    let referenceId = "";

    try {
      if (
        !token.current.value ||
        Date.now() - token.current.obtained > 100 * 60 * 1000
      )
        await loadToken();

      const wait = Math.max(0, 600 - (Date.now() - token.current.obtained));
      if (wait)
        await new Promise((resolve) => window.setTimeout(resolve, wait));

      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          ...(vertical ? { vertical } : {}),
          data: validation.data,
          token: token.current.value,
          website: honeypot,
        }),
      });

      const text = await response.text();
      let result: any = null;
      try {
        result = JSON.parse(text);
      } catch {
        // Response is not JSON
      }

      if (response.ok && result?.reference) {
        referenceId = result.reference;
        if (result.jobId) {
          setAllocatedJobId(result.jobId);
        }
      } else if (result?.errors) {
        setErrors(result.errors);
        focusError(result.errors);
        throw new Error(result.message || "Please check the highlighted fields.");
      } else {
        throw new Error(
          result?.message || "Unable to submit your enquiry. Please try again.",
        );
      }

      setReference(referenceId);

      // Persist submitted enquiry locally for offline cache
      try {
        const val: any = validation.data || values;
        const newRecord = {
          id: referenceId,
          createdAt: new Date().toISOString(),
          kind,
          vertical: vertical || "",
          status: "Pending",
          name: val.name || "",
          phone: val.phone || "",
          email: val.email || "",
          service:
            val.category ||
            val.service ||
            (vertical === "sales"
              ? "Sales Enquiry"
              : vertical === "installation"
                ? "Installation Request"
                : kind === "contact"
                  ? "General Contact"
                  : kind === "amc"
                    ? "AMC Maintenance"
                    : kind === "partnership"
                      ? "Brand Partnership"
                      : "Service / Repair"),
          brandModel: val.brandModel || "",
          deliveryStatus: val.deliveryStatus || "",
          message: val.message || "",
          pincode: val.pin || "",
          city: val.city || "",
          address: val.address || "",
        };
        const existing = JSON.parse(
          localStorage.getItem("cp_user_enquiries") || "[]",
        );
        localStorage.setItem(
          "cp_user_enquiries",
          JSON.stringify([
            newRecord,
            ...existing.filter((x: any) => x.id !== referenceId),
          ]),
        );
      } catch {}

      const formatted = formatEnquiryForWhatsApp(
        kind,
        validation.data || values,
        referenceId,
      );
      setWaLink(getWhatsAppUrl(formatted, "919810863934"));

      // Clear submitted form fields after successful submission
      setValues(initialData(kind, new URLSearchParams(), vertical));
      setErrors({});
      setHoneypot("");
      token.current.value = "";
      window.setTimeout(() => successRef.current?.focus(), 50);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Unable to submit your enquiry right now. Please try again shortly.",
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  if (reference)
    return (
      <div className="enquiry-form">
        <div
          className="form-success"
          role="status"
          tabIndex={-1}
          ref={successRef}
        >
          <CheckCircle2 size={48} strokeWidth={1.4} />
          <h3>Your enquiry is in.</h3>
          <p>
            Your enquiry has been submitted successfully! Our team will contact
            you shortly.
          </p>
          <strong className="reference-label">
            {allocatedJobId ? `SERVICE REQUEST ID: ${allocatedJobId}` : `REFERENCE: ${reference}`}
          </strong>
          {allocatedJobId && (
            <p style={{ margin: "0.25rem 0 0.75rem", fontSize: "15px", color: "#1683ff", fontWeight: 600 }}>
              ✓ Auto-allocated to verified technician for your PIN code area
            </p>
          )}

          <div className="whatsapp-forward-card">
            <a
              href={
                waLink ||
                getWhatsAppUrl(
                  formatEnquiryForWhatsApp(kind, values, reference),
                  "919810863934",
                )
              }
              target="_blank"
              rel="noopener noreferrer"
              className="button button-whatsapp-action"
            >
              <MessageCircle size={18} />
              Open WhatsApp Chat (9810863934)
            </a>
            <p className="whatsapp-help-note">
              Click above to send your complete enquiry directly to{" "}
              <strong>9810863934</strong> on WhatsApp.
            </p>
          </div>

          <p>
            This is an enquiry confirmation, not a confirmed appointment or
            service commitment.
          </p>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              setReference("");
              setAllocatedJobId("");
              setWaLink("");
              setValues(initialData(kind, params, vertical));
              setErrors({});
              setFormError("");
              setHoneypot("");
              loadToken().catch(() => {});
            }}
          >
            Send another enquiry
            <ArrowUpRight size={15} />
          </button>
        </div>
      </div>
    );

  const submitText =
    vertical === "installation"
      ? "Submit Installation Request"
      : vertical === "sales"
        ? "Submit Sales Enquiry"
        : submitLabels[kind];

  return (
    <form
      className="enquiry-form"
      onSubmit={submit}
      noValidate
      ref={formRef}
      aria-label={submitText}
    >
      <p className="required-note">
        Fields marked <span>*</span> are required.
      </p>
      {formError && (
        <div className="form-alert" role="alert">
          {formError}
        </div>
      )}
      <div className="honeypot" aria-hidden="true">
        <label htmlFor={`website-${kind}`}>Website</label>
        <input
          id={`website-${kind}`}
          name="website"
          tabIndex={-1}
          value={honeypot}
          onChange={(event) => setHoneypot(event.target.value)}
          autoComplete="off"
        />
      </div>
      <div className="form-grid">
        {kind === "partnership" &&
          field("company", "Company name", {
            required: true,
            full: true,
            autoComplete: "organization",
            placeholder: "Your company or organisation",
          })}
        {field(
          "name",
          kind === "partnership" ? "Contact person's name" : "Your name",
          {
            required: true,
            placeholder: "Full name",
            autoComplete: "name",
            maxLength: 80,
          },
        )}
        {field("phone", "Mobile number", {
          required: true,
          type: "tel",
          placeholder: "10-digit mobile number",
          autoComplete: "tel",
          maxLength: 20,
        })}
        {field(
          "email",
          kind === "partnership" ? "Business email" : "Email address",
          {
            required:
              kind === "partnership" || values.contactMethod === "Email",
            optional:
              kind !== "partnership" && values.contactMethod !== "Email",
            type: "email",
            autoComplete: "email",
            placeholder:
              kind === "partnership" ? "you@company.com" : "you@example.com",
            full: kind === "service",
            maxLength: 254,
          },
        )}
        {kind === "contact" &&
          vertical !== "sales" &&
          field("enquiryType", "Enquiry type", {
            required: true,
            options: enquiryTypes,
          })}
        {(kind === "service" || kind === "amc") && (
          <>
            {field("city", "City", {
              required: true,
              placeholder: "Your city",
              autoComplete: "address-level2",
              maxLength: 80,
            })}
            {field("pin", "PIN code", {
              required: true,
              placeholder: "6-digit PIN code",
              autoComplete: "postal-code",
              maxLength: 6,
            })}
          </>
        )}
        {(kind === "service" ||
          kind === "amc" ||
          vertical === "sales" ||
          (kind === "contact" &&
            ["Product Enquiry", "Installation", "Service Request"].includes(
              String(values.enquiryType),
            ))) &&
          field("category", "Appliance category", {
            required: kind !== "contact" || vertical === "sales",
            optional: kind === "contact" && vertical !== "sales",
            options:
              kind === "amc"
                ? [...applianceCategories, "Multiple appliances"]
                : applianceCategories,
            full: kind === "contact" && vertical !== "sales",
          })}
        {(kind === "service" || vertical === "sales") &&
          field(
            "brandModel",
            vertical === "sales" ? "Preferred brand & model" : "Brand & model",
            {
              optional: true,
              placeholder:
                vertical === "sales"
                  ? "Optional (e.g. LG, Daikin, Bosch, or budget range)"
                  : "If you know it",
              maxLength: 150,
            },
          )}
        {kind === "service" &&
          vertical === "installation" &&
          field("deliveryStatus", "Delivery status", {
            required: true,
            options: deliveryStatuses,
            full: true,
          })}
        {kind === "service" &&
          (vertical === "service" || vertical === "installation") &&
          field(
            "address",
            vertical === "installation"
              ? "Complete installation address"
              : "Service address",
            {
              required: true,
              full: true,
              placeholder:
                vertical === "installation"
                  ? "House/Flat no., building, street, landmark, and area"
                  : "House/Flat no., street, landmark, and area for technician visit",
              autoComplete: "street-address",
              maxLength: 300,
            },
          )}
        {kind === "amc" && (
          <>
            {field("applianceCount", "Number of appliances", {
              required: true,
              type: "number",
              min: "1",
              placeholder: "1",
            })}
            {field("plan", "Maintenance plan", {
              required: true,
              options: planNames,
              full: true,
            })}
          </>
        )}
        {kind === "partnership" && (
          <>
            {field("businessType", "Business type", {
              required: true,
              options: businessTypes,
            })}
            <fieldset
              className="field-full"
              style={{ border: 0, padding: 0, margin: 0 }}
            >
              <legend className="field-label">
                Required services <span className="required">*</span>
              </legend>
              <div className="checkbox-group">
                {partnershipServices.map((service) => (
                  <label className="checkbox-option" key={service}>
                    <input
                      type="checkbox"
                      name="requiredServices"
                      value={service}
                      checked={(values.requiredServices as string[]).includes(
                        service,
                      )}
                      onChange={(event) =>
                        update(
                          "requiredServices",
                          event.target.checked
                            ? [
                                ...(values.requiredServices as string[]),
                                service,
                              ]
                            : (values.requiredServices as string[]).filter(
                                (item) => item !== service,
                              ),
                        )
                      }
                      aria-describedby={
                        errors.requiredServices
                          ? "requiredServices-error"
                          : undefined
                      }
                    />
                    {service}
                  </label>
                ))}
              </div>
              {errors.requiredServices && (
                <p className="field-error" id="requiredServices-error">
                  {errors.requiredServices}
                </p>
              )}
            </fieldset>
            {field("territories", "Required cities or PIN codes", {
              required: true,
              full: true,
              placeholder: "Tell us where support is needed",
              maxLength: 1000,
            })}
            {field("volume", "Estimated monthly service volume", {
              required: true,
              full: true,
              options: volumes,
            })}
          </>
        )}
        {field(
          "message",
          kind === "partnership"
            ? "Additional requirements"
            : vertical === "installation"
              ? "Installation Requirements & Site Details"
              : vertical === "service"
                ? "Complaint description"
                : vertical === "sales"
                  ? "Purchase requirements"
                  : kind === "service"
                    ? "Tell us about the problem"
                    : kind === "amc"
                      ? "Your maintenance requirements"
                      : "How can we help?",
          {
            required: kind !== "partnership",
            optional: kind === "partnership",
            full: true,
            type: "textarea",
            placeholder:
              vertical === "installation"
                ? "Mention mounting surface, electrical/plumbing readiness, floor level, or any site details."
                : vertical === "sales"
                  ? "Share household size, room size, key features needed, or budget range."
                  : kind === "service"
                    ? "Describe the issue, when it started, and anything we should know."
                    : "Share a few details so we can understand what you need.",
          },
        )}
        {kind === "service" &&
          field("preferredDate", "Preferred appointment date", {
            optional: true,
            type: "date",
            min: indiaToday(),
            hint: "A preference only. Subject to confirmation.",
          })}
        {(kind === "service" || kind === "amc") &&
          field("contactMethod", "Preferred contact method", {
            required: true,
            options: ["Phone", "Email", "WhatsApp"],
            full: kind === "amc",
          })}
      </div>
      <div className="consent-field">
        <label className="checkbox-option">
          <input
            name="consent"
            type="checkbox"
            checked={Boolean(values.consent)}
            onChange={(event) => update("consent", event.target.checked)}
            aria-required="true"
            aria-invalid={Boolean(errors.consent)}
            aria-describedby={errors.consent ? "consent-error" : undefined}
          />
          <span>
            I agree to be contacted by Consumer Point about this enquiry and
            have read the{" "}
            <Link
              to="/privacy-policy"
              target="_blank"
              rel="noopener noreferrer"
            >
              Privacy Policy
            </Link>
            . My details will not be used for unrelated marketing.
          </span>
        </label>
        {errors.consent && (
          <p className="field-error" id="consent-error">
            {errors.consent}
          </p>
        )}
      </div>
      <button
        className="button button-primary form-submit"
        type="submit"
        disabled={loading}
      >
        {loading ? (
          <>
            <LoaderCircle size={17} className="spinner" />
            Securely submitting...
          </>
        ) : (
          <>
            {submitText}
            <ArrowUpRight size={17} />
          </>
        )}
      </button>
      <p className="form-privacy">
        <LockKeyhole size={12} />
        Your details are used to handle this enquiry. Availability, scope,
        charges, and appointments are confirmed separately.
      </p>
    </form>
  );
}

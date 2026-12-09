"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import { FieldErrorText } from "@/components/ui/FieldErrorText";
import {
  FORM_LIMITS,
  hasErrors,
  validateEmail,
  validateName,
  validateOptionalText,
  validatePublicInquiryForm,
  type FieldErrors,
  type InquiryField,
} from "@/lib/formValidation";
import { submitWebsiteInquiry } from "@/lib/publicWebsiteApi";

const PREFS_KEY = "moffin_privacy_preferences";

export default function PrivacySettingsPage() {
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);
  const [personalizationEnabled, setPersonalizationEnabled] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);

  // Data Subject Request
  const [requestType, setRequestType] = useState("Data Access Request (Export)");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRequest, setSubmittedRequest] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<InquiryField>>({});

  const clearFieldError = (field: InquiryField) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const validateSingleField = (field: InquiryField) => {
    let err: string | undefined;
    if (field === "fullName") err = validateName(fullName, "Full name");
    else if (field === "email") err = validateEmail(email);
    else if (field === "notes") {
      err = validateOptionalText(details, "Verification notes", 1, FORM_LIMITS.notesMax);
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(PREFS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            analytics?: boolean;
            personalization?: boolean;
          };
          if (typeof parsed.analytics === "boolean") {
            setAnalyticsEnabled(parsed.analytics);
          }
          if (typeof parsed.personalization === "boolean") {
            setPersonalizationEnabled(parsed.personalization);
          }
        }
      } catch {
        // Ignore storage availability
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSavePrefs = () => {
    try {
      window.localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          essential: true,
          analytics: analyticsEnabled,
          personalization: personalizationEnabled,
          updatedAt: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage availability
    }
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const handlePrivacyRequest = async (e: FormEvent) => {
    e.preventDefault();
    const errors = validatePublicInquiryForm({
      fullName,
      email,
      notes: details,
      notesLabel: "Verification notes",
    });
    if (hasErrors(errors)) {
      setFieldErrors(errors);
      setErrorMsg("Please correct the highlighted fields below.");
      return;
    }

    setFieldErrors({});
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await submitWebsiteInquiry({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        industry: "Privacy Center",
        selectedProducts: [requestType],
        notes: details.trim(),
        sourcePage: "privacy-settings",
      });
      setSubmittedRequest(true);
      setFullName("");
      setEmail("");
      setDetails("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not submit privacy request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow="Privacy Center · Consent & Data Controls"
      heroTitle="Privacy Settings"
      heroSubtitle="Manage how Mofinn processes diagnostic cookies, analytics preferences, and data subject privacy rights."
    >
      <section className="landing-container py-12 sm:py-16">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Consent Preferences */}
          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 lg:col-span-6">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#2621F3]" />
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                Cookie &amp; Telemetry Preferences
              </h2>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 sm:gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Strictly Necessary &amp; Authentication
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Required for CSRF protection, Socket.IO real-time delivery,
                    and authenticated portal sessions.
                  </p>
                </div>
                <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800">
                  <Lock className="h-3 w-3" /> Always Active
                </span>
              </div>

              <label className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4 cursor-pointer">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Performance &amp; Reliability Analytics
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Helps Mofinn measure gateway latency and checkout reliability
                    across regions.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={analyticsEnabled}
                  onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-[#3529FF]"
                />
              </label>

              <label className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4 cursor-pointer">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Regional Localization Preferences
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Remembers preferred regional currency and solution views.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={personalizationEnabled}
                  onChange={(e) => setPersonalizationEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-[#3529FF]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {savedNotice ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Preferences saved in your browser.
                </span>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={handleSavePrefs}
                className="rounded-xl bg-[#3529FF] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#493EFF] cursor-pointer"
              >
                Save Preferences
              </button>
            </div>
          </div>

          {/* Data Request Form */}
          <div className="rounded-2xl border border-indigo-200 bg-white p-5 sm:p-7 lg:col-span-6">
            <h2 className="text-xl font-bold text-slate-900">
              Data Subject Rights Request
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Submit a formal request to export, rectify, or delete personal
              inquiry records held by Mofinn.
            </p>

            {submittedRequest ? (
              <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-2">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                <p className="text-sm font-bold text-slate-900">
                  Privacy Request Submitted
                </p>
                <p className="text-xs text-slate-600">
                  Our Data Protection Desk will verify your identity and respond
                  within statutory timelines.
                </p>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={(e) => void handlePrivacyRequest(e)}
                className="mt-5 space-y-4"
              >
                {errorMsg && (
                  <p
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700"
                  >
                    {errorMsg}
                  </p>
                )}

                <select
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-900"
                >
                  <option value="Data Access Request (Export)">
                    Data Access Request (Export)
                  </option>
                  <option value="Data Erasure Request">
                    Data Erasure / Deletion Request
                  </option>
                  <option value="Data Correction Request">
                    Rectify / Update Record
                  </option>
                </select>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <input
                      type="text"
                      required
                      maxLength={FORM_LIMITS.nameMax}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        clearFieldError("fullName");
                      }}
                      onBlur={() => validateSingleField("fullName")}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      placeholder="Full Name *"
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none ${
                        fieldErrors.fullName
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-200 focus:border-[#3529FF]"
                      }`}
                    />
                    <FieldErrorText message={fieldErrors.fullName} />
                  </div>
                  <div>
                    <input
                      type="email"
                      required
                      maxLength={FORM_LIMITS.emailMax}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clearFieldError("email");
                      }}
                      onBlur={() => validateSingleField("email")}
                      aria-invalid={Boolean(fieldErrors.email)}
                      placeholder="Email Address *"
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none ${
                        fieldErrors.email
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-200 focus:border-[#3529FF]"
                      }`}
                    />
                    <FieldErrorText message={fieldErrors.email} />
                  </div>
                </div>

                <div>
                  <textarea
                    rows={3}
                    maxLength={FORM_LIMITS.notesMax}
                    value={details}
                    onChange={(e) => {
                      setDetails(e.target.value);
                      clearFieldError("notes");
                    }}
                    onBlur={() => validateSingleField("notes")}
                    aria-invalid={Boolean(fieldErrors.notes)}
                    placeholder="Provide any reference ID or verification notes..."
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none ${
                      fieldErrors.notes
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-slate-200 focus:border-[#3529FF]"
                    }`}
                  />
                  <FieldErrorText message={fieldErrors.notes} />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-slate-900 px-5 py-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? "Submitting..." : "Submit Privacy Request"}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}

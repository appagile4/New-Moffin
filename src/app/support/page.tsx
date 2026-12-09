"use client";

import { useMemo, useState, type FormEvent } from "react";
import { CheckCircle2, LifeBuoy, Search, Send } from "lucide-react";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import { FieldErrorText } from "@/components/ui/FieldErrorText";
import { SUPPORT_FAQS } from "@/data/footerPagesData";
import {
  FORM_LIMITS,
  hasErrors,
  validateEmail,
  validateName,
  validateOptionalText,
  validateRequiredText,
  validateSupportTicketForm,
  type FieldErrors,
  type SupportTicketField,
} from "@/lib/formValidation";
import { submitWebsiteInquiry } from "@/lib/publicWebsiteApi";

export default function SupportPage() {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");

  // Support Ticket Form
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [topic, setTopic] = useState("Technical Integration / API");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<SupportTicketField>>({});

  const clearFieldError = (field: SupportTicketField) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const validateSingleField = (field: SupportTicketField) => {
    let err: string | undefined;
    if (field === "topic") {
      err = topic.trim() ? undefined : "Please select a support topic.";
    } else if (field === "fullName") {
      err = validateName(fullName, "Full name");
    } else if (field === "email") {
      err = validateEmail(email);
    } else if (field === "company") {
      err = validateOptionalText(
        company,
        "Merchant ID / Company",
        FORM_LIMITS.companyMin,
        FORM_LIMITS.companyMax
      );
    } else if (field === "notes") {
      err = validateRequiredText(
        notes,
        "Ticket description",
        FORM_LIMITS.supportNotesMin,
        FORM_LIMITS.notesMax
      );
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(SUPPORT_FAQS.map((f) => f.category)))],
    []
  );

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SUPPORT_FAQS.filter((item) => {
      if (activeCategory !== "All" && item.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q)
      );
    });
  }, [search, activeCategory]);

  const handleSubmitTicket = async (e: FormEvent) => {
    e.preventDefault();
    const errors = validateSupportTicketForm({
      topic,
      fullName,
      email,
      company,
      notes,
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
        company: company.trim(),
        industry: "Merchant Support",
        selectedProducts: [topic],
        notes: notes.trim(),
        sourcePage: "support",
      });
      setSubmitted(true);
      setFullName("");
      setEmail("");
      setCompany("");
      setNotes("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not open support ticket."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow="Help & Support · 24/7 Operations"
      heroTitle="How can our support team help?"
      heroSubtitle="Search integration documentation, settlement FAQs, or raise a direct technical support inquiry with Mofinn Operations."
    >
      <section className="landing-container py-12 sm:py-16 space-y-10 sm:space-y-12">
        {/* System Health Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 sm:px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="h-3 w-3 shrink-0 rounded-full bg-emerald-500 animate-pulse" />
            <p className="text-xs sm:text-sm font-bold text-slate-900">
              All Payment Rails &amp; Socket APIs Operational
            </p>
          </div>
          <span className="text-xs font-semibold text-emerald-800">
            99.99% Uptime · Average Response &lt;15 mins
          </span>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left 7 Cols: Searchable FAQs */}
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h2 className="text-xl sm:text-2xl font-bold text-[#0A0E1A]">
                Knowledge Base &amp; FAQs
              </h2>
              <div className="relative w-full sm:w-60">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search help articles..."
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#3529FF] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                    activeCategory === cat
                      ? "bg-[#3529FF] text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="space-y-4">
              {filteredFaqs.map((faq) => (
                <div
                  key={faq.question}
                  className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
                >
                  <span className="inline-block rounded bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#2621F3]">
                    {faq.category}
                  </span>
                  <h3 className="mt-2 text-base font-bold text-slate-900">
                    {faq.question}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {faq.answer}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Right 5 Cols: Raise Support Ticket */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-indigo-200 bg-white p-5 sm:p-7 shadow-sm">
              <div className="flex items-center gap-2.5">
                <LifeBuoy className="h-5 w-5 text-[#3529FF]" />
                <h3 className="text-xl font-bold text-slate-900">
                  Raise a Support Ticket
                </h3>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Routed directly to SuperAdmin &amp; Operations Desk in real time.
              </p>

              {submitted ? (
                <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-2">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                  <p className="text-sm font-bold text-slate-900">
                    Support Ticket Logged
                  </p>
                  <p className="text-xs text-slate-600">
                    Our technical operations team will respond to your email
                    shortly.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="mt-2 rounded-lg bg-[#3529FF] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    Open Another Ticket
                  </button>
                </div>
              ) : (
                <form
                  noValidate
                  onSubmit={(e) => void handleSubmitTicket(e)}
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

                  <div>
                    <label
                      htmlFor="support-topic"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Support Topic *
                    </label>
                    <select
                      id="support-topic"
                      value={topic}
                      onChange={(e) => {
                        setTopic(e.target.value);
                        clearFieldError("topic");
                      }}
                      aria-invalid={Boolean(fieldErrors.topic)}
                      className={`w-full rounded-xl border bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-900 focus:outline-none ${
                        fieldErrors.topic
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-200 focus:border-[#3529FF]"
                      }`}
                    >
                      <option value="Technical Integration / API">
                        Technical Integration / API
                      </option>
                      <option value="Settlement & Payout Query">
                        Settlement &amp; Payout Query
                      </option>
                      <option value="KYC & Account Verification">
                        KYC &amp; Account Verification
                      </option>
                      <option value="Chargeback & Dispute Help">
                        Chargeback &amp; Dispute Help
                      </option>
                    </select>
                    <FieldErrorText message={fieldErrors.topic} />
                  </div>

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
                      aria-describedby={
                        fieldErrors.fullName ? "support-fullname-err" : undefined
                      }
                      placeholder="Your Full Name *"
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none ${
                        fieldErrors.fullName
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-200 focus:border-[#3529FF]"
                      }`}
                    />
                    <FieldErrorText
                      id="support-fullname-err"
                      message={fieldErrors.fullName}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                        aria-describedby={
                          fieldErrors.email ? "support-email-err" : undefined
                        }
                        placeholder="Registered Email *"
                        className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none ${
                          fieldErrors.email
                            ? "border-rose-400 focus:border-rose-500"
                            : "border-slate-200 focus:border-[#3529FF]"
                        }`}
                      />
                      <FieldErrorText
                        id="support-email-err"
                        message={fieldErrors.email}
                      />
                    </div>
                    <div>
                      <input
                        type="text"
                        maxLength={FORM_LIMITS.companyMax}
                        value={company}
                        onChange={(e) => {
                          setCompany(e.target.value);
                          clearFieldError("company");
                        }}
                        onBlur={() => validateSingleField("company")}
                        aria-invalid={Boolean(fieldErrors.company)}
                        aria-describedby={
                          fieldErrors.company ? "support-company-err" : undefined
                        }
                        placeholder="Merchant ID / Company"
                        className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none ${
                          fieldErrors.company
                            ? "border-rose-400 focus:border-rose-500"
                            : "border-slate-200 focus:border-[#3529FF]"
                        }`}
                      />
                      <FieldErrorText
                        id="support-company-err"
                        message={fieldErrors.company}
                      />
                    </div>
                  </div>

                  <div>
                    <textarea
                      rows={4}
                      required
                      maxLength={FORM_LIMITS.notesMax}
                      value={notes}
                      onChange={(e) => {
                        setNotes(e.target.value);
                        clearFieldError("notes");
                      }}
                      onBlur={() => validateSingleField("notes")}
                      aria-invalid={Boolean(fieldErrors.notes)}
                      aria-describedby={
                        fieldErrors.notes ? "support-notes-err" : undefined
                      }
                      placeholder="Describe your transaction ID, error code, or integration question (min 10 characters)..."
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none ${
                        fieldErrors.notes
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-200 focus:border-[#3529FF]"
                      }`}
                    />
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <div className="min-h-[16px] flex-1">
                        <FieldErrorText
                          id="support-notes-err"
                          message={fieldErrors.notes}
                        />
                      </div>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {notes.trim().length}/{FORM_LIMITS.notesMax}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#3529FF] px-5 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#493EFF] disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {submitting ? "Sending..." : "Submit Support Ticket"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}

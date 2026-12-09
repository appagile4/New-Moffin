"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import { FieldErrorText } from "@/components/ui/FieldErrorText";
import { INDUSTRY_PAGES } from "@/data/footerPagesData";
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

export default function IndustryDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug || "");
  const industry =
    INDUSTRY_PAGES.find((item) => item.slug === slug) ?? INDUSTRY_PAGES[0];

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<InquiryField>>({});

  const clearFieldError = (field: InquiryField) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const validateSingleField = (field: InquiryField) => {
    let err: string | undefined;
    if (field === "fullName") err = validateName(fullName, "Full name");
    else if (field === "email") err = validateEmail(email);
    else if (field === "company") {
      err = validateOptionalText(company, "Company", FORM_LIMITS.companyMin, FORM_LIMITS.companyMax);
    } else if (field === "notes") {
      err = validateOptionalText(notes, "Notes", 1, FORM_LIMITS.notesMax);
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault();
    const errors = validatePublicInquiryForm({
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
        industry: industry.title,
        selectedProducts: industry.recommendedRails.slice(0, 2),
        notes: notes.trim(),
        sourcePage: "industries",
      });
      setSubmitted(true);
      setFullName("");
      setEmail("");
      setCompany("");
      setNotes("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not submit request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow={`Industries We Serve · ${industry.badges.join(" / ")}`}
      heroTitle={industry.title}
      heroSubtitle={industry.summary}
    >
      <section className="landing-container py-[clamp(2rem,5vh,4rem)] space-y-[clamp(2rem,5vh,3.5rem)]">
        {/* Hero Visual Card */}
        <div className="grid grid-cols-1 items-center gap-[clamp(1.25rem,3vw,2.5rem)] rounded-2xl border border-slate-200 bg-white p-[clamp(1.1rem,2.5vw,1.75rem)] shadow-xs lg:grid-cols-12">
          <div className="overflow-hidden rounded-xl bg-slate-100 aspect-[16/10] lg:col-span-5">
            <img
              src={industry.image}
              alt={industry.title}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="space-y-4 sm:space-y-5 lg:col-span-7">
            <div className="flex flex-wrap gap-2">
              {industry.badges.map((b) => (
                <span
                  key={b}
                  className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-0.5 text-xs font-bold text-[#2621F3]"
                >
                  {b}
                </span>
              ))}
            </div>
            <h2 className="text-xl font-bold text-[#0A0E1A] sm:text-3xl">
              {industry.headline}
            </h2>
            <ul className="space-y-2.5">
              {industry.painPointsSolved.map((pt) => (
                <li
                  key={pt}
                  className="flex items-start gap-2.5 text-sm text-slate-700"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2AD5E8] mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Recommended Rails + Compliance + Contact */}
        <div className="grid grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <div className="rounded-2xl border border-slate-200 bg-[#F5F7FF] p-5 sm:p-6">
              <h3 className="text-base font-bold text-slate-900">
                Recommended Payment Rails
              </h3>
              <div className="mt-4 flex flex-wrap gap-2">
                {industry.recommendedRails.map((rail) => (
                  <Link
                    key={rail}
                    href={`/services/${rail
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, "-")
                      .replace(/^-|-$/g, "")}`}
                    className="rounded-lg border border-indigo-200 bg-white px-3.5 py-2 text-xs font-bold text-[#2621F3] hover:bg-indigo-50"
                  >
                    {rail}
                  </Link>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <ShieldCheck className="h-5 w-5 shrink-0 text-[#2621F3]" />
                Compliance &amp; Security Standards
              </h3>
              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {industry.complianceStandards.map((std) => (
                  <div
                    key={std}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700"
                  >
                    {std}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-indigo-200 bg-white p-5 sm:p-7 shadow-sm lg:col-span-6">
            <h3 className="text-xl font-bold text-slate-900">
              Speak with a {industry.title} Specialist
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Tailored acquiring and settlement solutions delivered by Mofinn.
            </p>

            {submitted ? (
              <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-2">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                <p className="text-sm font-bold text-slate-900">
                  Inquiry Submitted
                </p>
                <p className="text-xs text-slate-600">
                  Your {industry.title} onboarding request is logged for our
                  solutions team.
                </p>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={(e) => void handleRequest(e)}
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
                      placeholder="Work Email *"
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
                    placeholder="Company / Platform Name"
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none ${
                      fieldErrors.company
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-slate-200 focus:border-[#3529FF]"
                    }`}
                  />
                  <FieldErrorText message={fieldErrors.company} />
                </div>

                <div>
                  <textarea
                    rows={3}
                    maxLength={FORM_LIMITS.notesMax}
                    value={notes}
                    onChange={(e) => {
                      setNotes(e.target.value);
                      clearFieldError("notes");
                    }}
                    onBlur={() => validateSingleField("notes")}
                    aria-invalid={Boolean(fieldErrors.notes)}
                    placeholder="Tell us about your payment volume and target geographies..."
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
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#3529FF] px-5 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#493EFF] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? "Sending..." : "Connect with Mofinn"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}

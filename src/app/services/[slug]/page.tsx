"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { FourPointStar, OrbitRings } from "@/components/landing/OrbitRings";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import { FieldErrorText } from "@/components/ui/FieldErrorText";
import { SERVICE_PAGES } from "@/data/footerPagesData";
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

export default function ServiceDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug || "");
  const service =
    SERVICE_PAGES.find((s) => s.slug === slug) ?? SERVICE_PAGES[0];

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [monthlyVolume, setMonthlyVolume] = useState("$100K - $1M / month");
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

  const handleInquiry = async (e: FormEvent) => {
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
        selectedProducts: [service.title],
        monthlyVolume,
        notes: notes.trim(),
        sourcePage: "services",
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
      eyebrow={`Services & Solutions · ${service.eyebrow}`}
      heroTitle={service.title}
      heroSubtitle={service.summary}
    >
      <section className="landing-container py-[clamp(2rem,5vh,4rem)] space-y-[clamp(2.25rem,5.5vh,4rem)]">
        {/* Visual Hero Split */}
        <div className="grid grid-cols-1 items-center gap-[clamp(1.5rem,4vh,3rem)] rounded-2xl border border-slate-200 bg-[#F5F7FF] p-[clamp(1.15rem,3vw,3rem)] lg:grid-cols-12">
          <div className="space-y-4 sm:space-y-5 lg:col-span-6">
            <h2 className="fluid-subsection-title font-bold tracking-tight text-[#0A0E1A]">
              {service.headline}
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              {service.summary}
            </p>

            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3 sm:gap-4 sm:pt-3">
              {service.metrics.map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-indigo-100 bg-white p-3.5 sm:p-4"
                >
                  <p className="text-[clamp(1.15rem,2vw,1.5rem)] font-bold text-[#2621F3]">
                    {m.value}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-slate-500">
                    {m.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative flex min-h-[clamp(185px,32vh,280px)] items-center justify-center overflow-hidden rounded-xl lg:col-span-6">
            <OrbitRings
              stroke="rgba(53, 41, 255, 0.22)"
              className="absolute h-[clamp(200px,42vmin,360px)] w-[clamp(200px,42vmin,360px)]"
            />
            <FourPointStar
              size={14}
              color="#3529FF"
              className="absolute left-6 sm:left-12 top-10 sm:top-14"
            />
            <FourPointStar
              size={12}
              color="#2AD5E8"
              className="absolute right-8 sm:right-14 bottom-10 sm:bottom-12"
            />
            {service.isLogoShowcase ? (
              <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 items-center gap-4 sm:gap-6 rounded-2xl bg-white/80 p-4 sm:p-6 backdrop-blur-xs">
                <img
                  src="/images/landing/logo-paypal.png"
                  alt="PayPal"
                  className="h-[clamp(1.4rem,3vw,2rem)] w-auto object-contain mx-auto"
                />
                <img
                  src="/images/landing/logo-playplus.png"
                  alt="Play+"
                  className="h-[clamp(1.5rem,3.2vw,2.25rem)] w-auto object-contain mx-auto"
                />
                <img
                  src="/images/landing/logo-applepay.png"
                  alt="Apple Pay"
                  className="h-[clamp(1.25rem,2.6vw,1.75rem)] w-auto object-contain mx-auto"
                />
                <img
                  src="/images/landing/logo-pix.png"
                  alt="Pix"
                  className="h-[clamp(1.5rem,3.2vw,2.25rem)] w-auto object-contain mx-auto"
                />
                <img
                  src="/images/landing/logo-googlepay.png"
                  alt="Google Pay"
                  className="h-[clamp(1.25rem,2.6vw,1.75rem)] w-auto object-contain mx-auto"
                />
                <img
                  src="/images/landing/logo-alipay.png"
                  alt="Alipay"
                  className="h-[clamp(1.25rem,2.6vw,1.75rem)] w-auto object-contain mx-auto"
                />
              </div>
            ) : (
              <img
                src={service.image}
                alt={service.title}
                className="relative z-10 max-h-[clamp(155px,30vh,280px)] w-auto object-contain drop-shadow-[0_18px_32px_rgba(38,33,243,0.18)]"
              />
            )}
          </div>
        </div>

        {/* Capabilities */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
          {service.capabilities.map((cap) => (
            <div
              key={cap.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs"
            >
              <h3 className="text-base font-bold text-slate-900">
                {cap.title}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                {cap.detail}
              </p>
            </div>
          ))}
        </div>

        {/* Integration Flow + Live Sales Request */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="space-y-5 lg:col-span-6">
            <h3 className="text-xl sm:text-2xl font-bold text-[#0A0E1A]">
              How Integration Works
            </h3>
            <div className="space-y-4">
              {service.integrationSteps.map((step, i) => (
                <div
                  key={step}
                  className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#3529FF] text-xs font-bold text-white">
                    {i + 1}
                  </span>
                  <p className="text-sm font-medium text-slate-700 pt-0.5">
                    {step}
                  </p>
                </div>
              ))}
            </div>

            <div className="pt-2 flex flex-wrap gap-2">
              {SERVICE_PAGES.filter((s) => s.slug !== service.slug)
                .slice(0, 5)
                .map((other) => (
                  <Link
                    key={other.slug}
                    href={`/services/${other.slug}`}
                    className="rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#3529FF] hover:text-[#3529FF]"
                  >
                    {other.title}
                  </Link>
                ))}
            </div>
          </div>

          <div className="rounded-2xl border border-indigo-200 bg-white p-5 sm:p-7 shadow-sm lg:col-span-6">
            <h3 className="text-xl font-bold text-slate-900">
              Enable {service.title} for Your Business
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Submit your merchant profile and receive sandbox credentials plus
              tailored pricing.
            </p>

            {submitted ? (
              <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-2">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                <p className="text-sm font-bold text-slate-900">
                  Inquiry Received
                </p>
                <p className="text-xs text-slate-600">
                  Our {service.title} team will reach out shortly.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="mt-2 rounded-lg bg-[#3529FF] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  Send Another Request
                </button>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={(e) => void handleInquiry(e)}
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

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                      placeholder="Company Name"
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none ${
                        fieldErrors.company
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-200 focus:border-[#3529FF]"
                      }`}
                    />
                    <FieldErrorText message={fieldErrors.company} />
                  </div>
                  <select
                    value={monthlyVolume}
                    onChange={(e) => setMonthlyVolume(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-900"
                  >
                    <option value="Under $100K / month">Under $100K / month</option>
                    <option value="$100K - $1M / month">$100K - $1M / month</option>
                    <option value="$1M - $10M / month">$1M - $10M / month</option>
                    <option value="$10M+ / month">$10M+ / month</option>
                  </select>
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
                    placeholder="Share target regions, currencies, or integration questions..."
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
                  {submitting ? "Submitting..." : `Request ${service.title}`}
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

"use client";

import { useState, type FormEvent } from "react";
import { Briefcase, CheckCircle2, MapPin, Send } from "lucide-react";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import { FieldErrorText } from "@/components/ui/FieldErrorText";
import { CAREER_OPENINGS } from "@/data/footerPagesData";
import {
  FORM_LIMITS,
  hasErrors,
  validateEmail,
  validateName,
  validateOptionalPhone,
  validateOptionalText,
  validatePublicInquiryForm,
  type FieldErrors,
  type InquiryField,
} from "@/lib/formValidation";
import { submitWebsiteInquiry } from "@/lib/publicWebsiteApi";

export default function CareersPage() {
  const [selectedRole, setSelectedRole] = useState(CAREER_OPENINGS[0].title);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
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
    else if (field === "phone") err = validateOptionalPhone(phone);
    else if (field === "country") {
      err = validateOptionalText(country, "Location / Country", FORM_LIMITS.countryMin, FORM_LIMITS.countryMax);
    } else if (field === "notes") {
      err = validateOptionalText(notes, "Summary", 1, FORM_LIMITS.notesMax);
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const handleApply = async (e: FormEvent) => {
    e.preventDefault();
    const errors = validatePublicInquiryForm({
      fullName,
      email,
      phone,
      country,
      notes,
      notesLabel: "Summary",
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
        phone: phone.trim(),
        country: country.trim(),
        industry: "Careers / Talent",
        selectedProducts: [selectedRole],
        notes: notes.trim() || `Role Application: ${selectedRole}`,
        sourcePage: "careers",
      });
      setSubmitted(true);
      setFullName("");
      setEmail("");
      setPhone("");
      setCountry("");
      setNotes("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not submit application."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow="Our Business · Careers"
      heroTitle="Build the financial rails powering global digital commerce"
      heroSubtitle="Join engineers, risk strategists, and payments architects across Dubai, London, and remote hubs worldwide."
    >
      <section className="landing-container py-12 sm:py-16 lg:py-20">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left 7 Cols: Open Roles */}
          <div className="space-y-5 lg:col-span-7">
            <h2 className="text-xl sm:text-2xl font-bold text-[#0A0E1A]">
              Open Positions ({CAREER_OPENINGS.length})
            </h2>

            {CAREER_OPENINGS.map((role) => {
              const isSelected = selectedRole === role.title;
              return (
                <article
                  key={role.id}
                  className={`rounded-2xl border p-5 sm:p-6 transition-all ${
                    isSelected
                      ? "border-[#3529FF] bg-[#F5F7FF]"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="inline-block rounded-full bg-indigo-50 px-3 py-0.5 text-[11px] font-bold text-[#2621F3]">
                        {role.department}
                      </span>
                      <h3 className="mt-2 text-lg font-bold text-slate-900">
                        {role.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRole(role.title);
                        setSubmitted(false);
                      }}
                      className={`rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                        isSelected
                          ? "bg-[#3529FF] text-white"
                          : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {isSelected ? "Selected Role" : "Apply Now"}
                    </button>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    {role.summary}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#2621F3]" />
                      {role.location}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Briefcase className="h-3.5 w-3.5 text-[#2621F3]" />
                      {role.type}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Right 5 Cols: Live Application Form */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-indigo-200 bg-white p-5 sm:p-7 shadow-sm lg:sticky lg:top-8">
              <h3 className="text-xl font-bold text-slate-900">
                Quick Role Application
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Submissions go directly to Mofinn SuperAdmin talent &amp; hiring
                leads.
              </p>

              {submitted ? (
                <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center space-y-2">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                  <p className="text-sm font-bold text-slate-900">
                    Application Received
                  </p>
                  <p className="text-xs text-slate-600">
                    Thank you for applying for {selectedRole}. Our hiring desk
                    will contact you shortly.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="mt-2 rounded-lg bg-[#3529FF] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    Apply for Another Role
                  </button>
                </div>
              ) : (
                <form
                  noValidate
                  onSubmit={(e) => void handleApply(e)}
                  className="mt-5 space-y-4"
                >
                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Target Role
                    </label>
                    <select
                      value={selectedRole}
                      onChange={(e) => setSelectedRole(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-900"
                    >
                      {CAREER_OPENINGS.map((r) => (
                        <option key={r.id} value={r.title}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Full Name *
                    </label>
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
                      placeholder="Your full name"
                      className={`w-full rounded-xl border px-3 py-2.5 text-xs text-slate-900 focus:outline-none ${
                        fieldErrors.fullName
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-200 focus:border-[#3529FF]"
                      }`}
                    />
                    <FieldErrorText message={fieldErrors.fullName} />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Email *
                      </label>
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
                        placeholder="you@example.com"
                        className={`w-full rounded-xl border px-3 py-2.5 text-xs text-slate-900 focus:outline-none ${
                          fieldErrors.email
                            ? "border-rose-400 focus:border-rose-500"
                            : "border-slate-200 focus:border-[#3529FF]"
                        }`}
                      />
                      <FieldErrorText message={fieldErrors.email} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Phone
                      </label>
                      <input
                        type="tel"
                        maxLength={20}
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          clearFieldError("phone");
                        }}
                        onBlur={() => validateSingleField("phone")}
                        aria-invalid={Boolean(fieldErrors.phone)}
                        placeholder="+971..."
                        className={`w-full rounded-xl border px-3 py-2.5 text-xs text-slate-900 focus:outline-none ${
                          fieldErrors.phone
                            ? "border-rose-400 focus:border-rose-500"
                            : "border-slate-200 focus:border-[#3529FF]"
                        }`}
                      />
                      <FieldErrorText message={fieldErrors.phone} />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Location / Country
                    </label>
                    <input
                      type="text"
                      maxLength={FORM_LIMITS.countryMax}
                      value={country}
                      onChange={(e) => {
                        setCountry(e.target.value);
                        clearFieldError("country");
                      }}
                      onBlur={() => validateSingleField("country")}
                      aria-invalid={Boolean(fieldErrors.country)}
                      placeholder="Dubai, UAE"
                      className={`w-full rounded-xl border px-3 py-2.5 text-xs text-slate-900 focus:outline-none ${
                        fieldErrors.country
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-slate-200 focus:border-[#3529FF]"
                      }`}
                    />
                    <FieldErrorText message={fieldErrors.country} />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      LinkedIn / Portfolio URL &amp; Summary
                    </label>
                    <textarea
                      rows={4}
                      maxLength={FORM_LIMITS.notesMax}
                      value={notes}
                      onChange={(e) => {
                        setNotes(e.target.value);
                        clearFieldError("notes");
                      }}
                      onBlur={() => validateSingleField("notes")}
                      aria-invalid={Boolean(fieldErrors.notes)}
                      placeholder="Share your LinkedIn/GitHub link and relevant experience..."
                      className={`w-full rounded-xl border px-3 py-2.5 text-xs text-slate-900 focus:outline-none ${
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
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3529FF] px-5 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#493EFF] disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {submitting ? "Submitting..." : "Submit Application"}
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

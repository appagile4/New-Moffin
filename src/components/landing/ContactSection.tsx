"use client";

import { CheckCircle2, Layers, User } from "lucide-react";
import { useState, type FormEvent } from "react";
import { INDUSTRIES_LIST, SERVICE_OFFERS } from "@/data/landingData";
import { OrbitRings } from "@/components/landing/OrbitRings";
import { FieldErrorText } from "@/components/ui/FieldErrorText";
import {
  FORM_LIMITS,
  hasErrors,
  validateContactStep1Form,
  validateEmail,
  validateName,
  validateOptionalPhone,
  validateOptionalText,
  type ContactStep1Field,
  type FieldErrors,
} from "@/lib/formValidation";
import { submitWebsiteInquiry } from "@/lib/publicWebsiteApi";

interface ContactSectionProps {
  step: 1 | 2;
  onStepChange: (nextStep: 1 | 2) => void;
  submitted: boolean;
  onSubmittedChange: (nextSubmitted: boolean) => void;
  industry: string;
  onIndustryChange: (nextIndustry: string) => void;
  selectedProducts: string[];
  onToggleProduct: (productTitle: string) => void;
  sourcePage?: string;
}

export function ContactSection({
  step,
  onStepChange,
  submitted,
  onSubmittedChange,
  industry,
  onIndustryChange,
  selectedProducts,
  onToggleProduct,
  sourcePage = "landing",
}: ContactSectionProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<ContactStep1Field | "products" | "notes">>({});
  const [submitting, setSubmitting] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [country, setCountry] = useState("");

  const [monthlyVolume, setMonthlyVolume] = useState("$100K - $1M / month");
  const [notes, setNotes] = useState("");

  const clearFieldError = (field: ContactStep1Field | "products" | "notes") => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const validateStep1Field = (field: ContactStep1Field) => {
    let err: string | undefined;
    if (field === "fullName") err = validateName(fullName, "Full name");
    else if (field === "email") err = validateEmail(email);
    else if (field === "phone") err = validateOptionalPhone(phone);
    else if (field === "company") {
      err = validateOptionalText(company, "Company", FORM_LIMITS.companyMin, FORM_LIMITS.companyMax);
    } else if (field === "country") {
      err = validateOptionalText(country, "Country", FORM_LIMITS.countryMin, FORM_LIMITS.countryMax);
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const handleContinueStep1 = (e: FormEvent) => {
    e.preventDefault();
    const errors = validateContactStep1Form({
      fullName,
      email,
      phone,
      company,
      country,
    });
    if (hasErrors(errors)) {
      setFieldErrors((prev) => ({ ...prev, ...errors }));
      setErrorMsg("Please correct the highlighted fields to continue.");
      return;
    }
    setErrorMsg(null);
    onStepChange(2);
  };

  const handleSubmitFinal = async (e: FormEvent) => {
    e.preventDefault();
    const step1Errors = validateContactStep1Form({
      fullName,
      email,
      phone,
      company,
      country,
    });
    if (hasErrors(step1Errors)) {
      setFieldErrors((prev) => ({ ...prev, ...step1Errors }));
      setErrorMsg("Please complete valid contact details in Step 1 first.");
      onStepChange(1);
      return;
    }
    const notesErr = validateOptionalText(notes, "Additional notes", 1, FORM_LIMITS.notesMax);
    if (selectedProducts.length === 0 || notesErr) {
      setFieldErrors((prev) => ({
        ...prev,
        products:
          selectedProducts.length === 0
            ? "Select at least one solution you are interested in."
            : undefined,
        notes: notesErr,
      }));
      setErrorMsg(
        selectedProducts.length === 0
          ? "Select at least one solution you are interested in."
          : notesErr ?? null
      );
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
        company: company.trim(),
        industry: industry.trim(),
        country: country.trim(),
        selectedProducts,
        monthlyVolume,
        notes: notes.trim(),
        sourcePage,
      });
      onSubmittedChange(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not submit your inquiry right now. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    onSubmittedChange(false);
    onStepChange(1);
    setErrorMsg(null);
    setFieldErrors({});
  };

  return (
    <section id="contact" className="bg-white py-[clamp(2rem,5.5vh,5.25rem)]">
      <div className="landing-container">
        <div className="grid grid-cols-1 items-stretch gap-5 sm:gap-7 lg:grid-cols-12">
          {/* LEFT ELECTRIC BLUE GUIDE PANEL */}
          <div
            className="relative flex flex-col justify-between overflow-hidden rounded-2xl p-[clamp(1.25rem,2.8vw,2.5rem)] text-white shadow-[0_24px_50px_-18px_rgba(38,33,243,0.45)] lg:col-span-5"
            style={{
              background:
                "linear-gradient(155deg, #3D3BFF 0%, #2722EF 54%, #1A14CC 100%)",
            }}
          >
            <OrbitRings
              stroke="rgba(255, 255, 255, 0.16)"
              className="absolute -right-24 top-16 h-[clamp(220px,36vmin,380px)] w-[clamp(220px,36vmin,380px)]"
            />

            <div className="relative z-10">
              <div
                className="inline-block border border-white/35 bg-white/10 px-5 py-1.5 text-xs font-medium text-white"
                style={{
                  clipPath:
                    "polygon(10px 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 10px 100%, 0 50%)",
                }}
              >
                Contact US
              </div>

              <h2 className="fluid-subsection-title mt-[clamp(0.9rem,2.2vh,1.5rem)] font-bold tracking-tight">
                Unlock your payment potential
              </h2>

              <p className="mt-2.5 text-[13.5px] leading-[1.6] text-indigo-100/85">
                In the experience economy, every payment is a moment that shapes
                how customers feel. Mofinn helps merchants deliver seamless,
                secure payment experiences that drive loyalty and growth.
              </p>

              {/* Step Switcher List */}
              <div className="mt-[clamp(1.25rem,3vh,2.25rem)] space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onSubmittedChange(false);
                    onStepChange(1);
                    setErrorMsg(null);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[13px] font-semibold transition-all cursor-pointer ${
                    step === 1 && !submitted
                      ? "bg-[#050508] text-white shadow-md"
                      : "text-indigo-100/85 hover:bg-white/10"
                  }`}
                >
                  <span>Step 1 : Personal Information</span>
                  {step === 1 && !submitted && (
                    <span className="shrink-0 text-xs text-[#2AD5E8]">▶</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSubmittedChange(false);
                    onStepChange(2);
                    setErrorMsg(null);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[13px] font-semibold transition-all cursor-pointer ${
                    step === 2 && !submitted
                      ? "bg-[#050508] text-white shadow-md"
                      : "text-indigo-100/85 hover:bg-white/10"
                  }`}
                >
                  <span>Step 2 : Product Interest</span>
                  {step === 2 && !submitted && (
                    <span className="shrink-0 text-xs text-[#2AD5E8]">▶</span>
                  )}
                </button>
              </div>
            </div>

            {/* Bottom 3D Transparent Envelope Graphic */}
            <div className="relative z-10 mt-5 sm:mt-6 flex justify-end sm:pr-4">
              <img
                src="/images/landing/envelope-3d.png"
                alt="Contact inbox notification"
                loading="lazy"
                className="h-[clamp(105px,22vh,215px)] w-auto object-contain drop-shadow-[0_24px_38px_rgba(5,5,25,0.4)]"
              />
            </div>
          </div>

          {/* RIGHT WHITE FORM PANEL */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 border-t-4 border-t-[#3529FF] bg-white p-[clamp(1.25rem,2.8vw,2.5rem)] shadow-[0_20px_50px_-22px_rgba(15,23,42,0.14)] lg:col-span-7">
            {submitted ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 sm:py-12 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-9 w-9" />
                </div>
                <h3 className="mt-5 text-2xl font-bold text-slate-900">
                  Inquiry Submitted
                </h3>
                <p className="mt-2 max-w-md text-sm text-slate-600">
                  Thank you, <span className="font-semibold">{fullName}</span>.
                  Our solutions team will reach out to{" "}
                  <span className="font-semibold">{email}</span> regarding{" "}
                  <span className="font-semibold">
                    {selectedProducts.join(", ")}
                  </span>
                  .
                </p>
                <button
                  type="button"
                  onClick={handleReset}
                  className="mt-7 rounded-lg bg-[#050508] px-6 py-3 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Submit Another Request
                </button>
              </div>
            ) : step === 1 ? (
              <form
                noValidate
                onSubmit={handleContinueStep1}
                className="flex flex-1 flex-col justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-[#3529FF]">
                        <User className="h-5 w-5" />
                      </div>
                      <h3 className="text-[clamp(1.18rem,1.9vw,1.5rem)] font-bold tracking-tight text-[#0A0E1A]">
                        Personal Information
                      </h3>
                    </div>
                    <span className="whitespace-nowrap text-xs font-medium text-slate-400">
                      Step 1 of 2
                    </span>
                  </div>

                  <p className="mt-3 text-[13.5px] leading-relaxed text-slate-500">
                    In the experience economy, every payment is a moment that
                    shapes how customers feel. Mofinn helps merchants deliver
                    seamless, secure payment experiences that drive loyalty and
                    growth.
                  </p>

                  {errorMsg && (
                    <p className="mt-3 rounded-lg bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                      {errorMsg}
                    </p>
                  )}

                  <div className="mt-[clamp(1rem,2.5vh,1.5rem)] space-y-[clamp(0.75rem,2vh,1.25rem)]">
                    <div>
                      <label className="mb-1.5 block text-[12.5px] font-bold text-slate-800">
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
                        onBlur={() => validateStep1Field("fullName")}
                        aria-invalid={Boolean(fieldErrors.fullName)}
                        placeholder="Henry Harvey"
                        className={`w-full rounded-lg border bg-white px-4 py-[clamp(0.55rem,1.2vh,0.75rem)] text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                          fieldErrors.fullName
                            ? "border-rose-400 focus:border-rose-500"
                            : "border-slate-200 focus:border-[#3529FF]"
                        }`}
                      />
                      <FieldErrorText message={fieldErrors.fullName} />
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-[12.5px] font-bold text-slate-800">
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
                          onBlur={() => validateStep1Field("email")}
                          aria-invalid={Boolean(fieldErrors.email)}
                          placeholder="henry@company.com"
                          className={`w-full rounded-lg border bg-white px-4 py-[clamp(0.55rem,1.2vh,0.75rem)] text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                            fieldErrors.email
                              ? "border-rose-400 focus:border-rose-500"
                              : "border-slate-200 focus:border-[#3529FF]"
                          }`}
                        />
                        <FieldErrorText message={fieldErrors.email} />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[12.5px] font-bold text-slate-800">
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
                          onBlur={() => validateStep1Field("phone")}
                          aria-invalid={Boolean(fieldErrors.phone)}
                          placeholder="+1 (555) 234-5678"
                          className={`w-full rounded-lg border bg-white px-4 py-[clamp(0.55rem,1.2vh,0.75rem)] text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                            fieldErrors.phone
                              ? "border-rose-400 focus:border-rose-500"
                              : "border-slate-200 focus:border-[#3529FF]"
                          }`}
                        />
                        <FieldErrorText message={fieldErrors.phone} />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-[12.5px] font-bold text-slate-800">
                          Company
                        </label>
                        <input
                          type="text"
                          maxLength={FORM_LIMITS.companyMax}
                          value={company}
                          onChange={(e) => {
                            setCompany(e.target.value);
                            clearFieldError("company");
                          }}
                          onBlur={() => validateStep1Field("company")}
                          aria-invalid={Boolean(fieldErrors.company)}
                          placeholder="Acme Commerce Ltd."
                          className={`w-full rounded-lg border bg-white px-4 py-[clamp(0.55rem,1.2vh,0.75rem)] text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                            fieldErrors.company
                              ? "border-rose-400 focus:border-rose-500"
                              : "border-slate-200 focus:border-[#3529FF]"
                          }`}
                        />
                        <FieldErrorText message={fieldErrors.company} />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[12.5px] font-bold text-slate-800">
                          Industry
                        </label>
                        <select
                          value={industry}
                          onChange={(e) => onIndustryChange(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-4 py-[clamp(0.55rem,1.2vh,0.75rem)] text-sm text-slate-900 focus:border-[#3529FF] focus:outline-none"
                        >
                          <option value="">Select Industry</option>
                          {INDUSTRIES_LIST.map((ind) => (
                            <option key={ind.id} value={ind.title}>
                              {ind.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[12.5px] font-bold text-slate-800">
                        Country
                      </label>
                      <input
                        type="text"
                        maxLength={FORM_LIMITS.countryMax}
                        value={country}
                        onChange={(e) => {
                          setCountry(e.target.value);
                          clearFieldError("country");
                        }}
                        onBlur={() => validateStep1Field("country")}
                        aria-invalid={Boolean(fieldErrors.country)}
                        placeholder="United Kingdom"
                        className={`w-full rounded-lg border bg-white px-4 py-[clamp(0.55rem,1.2vh,0.75rem)] text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                          fieldErrors.country
                            ? "border-rose-400 focus:border-rose-500"
                            : "border-slate-200 focus:border-[#3529FF]"
                        }`}
                      />
                      <FieldErrorText message={fieldErrors.country} />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="relative mt-[clamp(1.25rem,3vh,2rem)] flex w-full items-center justify-center rounded-md bg-[#050508] px-10 py-[clamp(0.75rem,1.6vh,1rem)] text-sm font-bold text-white transition-colors hover:bg-slate-900 cursor-pointer"
                >
                  <span>Continue</span>
                  <span className="absolute right-5 text-base text-[#2AD5E8]">
                    ▶
                  </span>
                </button>
              </form>
            ) : (
              <form
                noValidate
                onSubmit={(e) => void handleSubmitFinal(e)}
                className="flex flex-1 flex-col justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-[#3529FF]">
                        <Layers className="h-5 w-5" />
                      </div>
                      <h3 className="text-[clamp(1.18rem,1.9vw,1.5rem)] font-bold tracking-tight text-[#0A0E1A]">
                        Product Interest
                      </h3>
                    </div>
                    <span className="whitespace-nowrap text-xs font-medium text-slate-400">
                      Step 2 of 2
                    </span>
                  </div>

                  <p className="mt-3 text-[13.5px] leading-relaxed text-slate-500">
                    Choose the payment capabilities and estimated transaction
                    volume for your business rollout.
                  </p>

                  {errorMsg && (
                    <p className="mt-3 rounded-lg bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                      {errorMsg}
                    </p>
                  )}

                  <div className="mt-[clamp(1rem,2.5vh,1.5rem)] space-y-5">
                    <div>
                      <label className="mb-2 block text-[12.5px] font-bold text-slate-800">
                        Solutions Required
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {SERVICE_OFFERS.map((offer) => {
                          const active = selectedProducts.includes(offer.title);
                          return (
                            <button
                              key={offer.id}
                              type="button"
                              onClick={() => {
                                onToggleProduct(offer.title);
                                clearFieldError("products");
                              }}
                              className={`rounded-lg border px-3 sm:px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                                active
                                  ? "border-[#3529FF] bg-[#3529FF] text-white"
                                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300"
                              }`}
                            >
                              {offer.title}
                            </button>
                          );
                        })}
                      </div>
                      <FieldErrorText message={fieldErrors.products} />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[12.5px] font-bold text-slate-800">
                        Estimated Monthly Volume
                      </label>
                      <select
                        value={monthlyVolume}
                        onChange={(e) => setMonthlyVolume(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-4 py-[clamp(0.55rem,1.2vh,0.75rem)] text-sm text-slate-900 focus:border-[#3529FF] focus:outline-none"
                      >
                        <option value="Under $100K / month">Under $100K / month</option>
                        <option value="$100K - $1M / month">$100K - $1M / month</option>
                        <option value="$1M - $10M / month">$1M - $10M / month</option>
                        <option value="$10M+ / month">$10M+ / month</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[12.5px] font-bold text-slate-800">
                        Additional Notes
                      </label>
                      <textarea
                        rows={3}
                        maxLength={FORM_LIMITS.notesMax}
                        value={notes}
                        onChange={(e) => {
                          setNotes(e.target.value);
                          clearFieldError("notes");
                        }}
                        aria-invalid={Boolean(fieldErrors.notes)}
                        placeholder="Share target regions, currencies, or integration timelines..."
                        className={`w-full rounded-lg border bg-white px-4 py-[clamp(0.55rem,1.2vh,0.75rem)] text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                          fieldErrors.notes
                            ? "border-rose-400 focus:border-rose-500"
                            : "border-slate-200 focus:border-[#3529FF]"
                        }`}
                      />
                      <FieldErrorText message={fieldErrors.notes} />
                    </div>
                  </div>
                </div>

                <div className="mt-[clamp(1.25rem,3vh,2rem)] flex flex-col-reverse sm:flex-row sm:items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      onStepChange(1);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-6 py-[clamp(0.75rem,1.6vh,1rem)] text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="relative flex flex-1 items-center justify-center rounded-md bg-[#050508] px-11 py-[clamp(0.75rem,1.6vh,1rem)] text-sm font-bold text-white transition-colors hover:bg-slate-900 disabled:opacity-60 cursor-pointer"
                  >
                    <span>{submitting ? "Submitting..." : "Submit Request"}</span>
                    <span className="absolute right-5 text-base text-[#2AD5E8]">
                      ▶
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

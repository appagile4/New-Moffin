"use client";

import { useMemo, useState, type FormEvent } from "react";
import { CheckCircle2, LifeBuoy, Search, Send } from "lucide-react";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import { RequesterSupportPortal } from "@/components/support/RequesterSupportPortal";
import { SUPPORT_FAQS } from "@/data/footerPagesData";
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
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await submitWebsiteInquiry({
        fullName: fullName.trim(),
        email: email.trim(),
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

        {/* Signed-In Customer & Vendor Support Desk */}
        <RequesterSupportPortal />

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
                  onSubmit={(e) => void handleSubmitTicket(e)}
                  className="mt-5 space-y-4"
                >
                  {errorMsg && (
                    <p className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
                      {errorMsg}
                    </p>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Support Topic
                    </label>
                    <select
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-900"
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
                  </div>

                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your Full Name *"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 focus:border-[#3529FF] focus:outline-none"
                  />

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Registered Email *"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 focus:border-[#3529FF] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="Merchant ID / Company"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 focus:border-[#3529FF] focus:outline-none"
                    />
                  </div>

                  <textarea
                    rows={4}
                    required
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Describe your transaction ID, error code, or integration question..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 focus:border-[#3529FF] focus:outline-none"
                  />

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

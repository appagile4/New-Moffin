import Link from "next/link";
import { PublicPageShell } from "@/components/landing/PublicPageShell";

const TERMS_SECTIONS = [
  {
    title: "1. Scope of Mofinn Services",
    body: "Mofinn provides payment orchestration APIs, merchant acquiring connectivity, local payment rail integrations, and settlement reporting tools subject to verified KYC/KYB onboarding and applicable regional payment scheme rules.",
  },
  {
    title: "2. Merchant Compliance & Prohibited Activities",
    body: "Merchants must maintain accurate beneficial ownership records, adhere to card network and regional central bank guidelines, and refrain from processing sanctioned, fraudulent, or unauthorized transactions.",
  },
  {
    title: "3. Settlement, Fees & Reserves",
    body: "Processing fees, FX conversion margins, commission tiers, and settlement cycles are governed by your executed Mofinn Merchant Schedule and real-time portal disclosures.",
  },
  {
    title: "4. Security, API Credentials & Availability",
    body: "Each merchant and editorial operator is responsible for safeguarding JWT credentials, webhook signing secrets, and SuperAdmin access controls against unauthorized distribution.",
  },
  {
    title: "5. Intellectual Property & Editorial Content",
    body: "All trademarks, brand artwork, software interfaces, and editorial insights published on Mofinn remain the proprietary property of Mofinn Global Payments HQ.",
  },
];

export default function TermsAndConditionsPage() {
  return (
    <PublicPageShell
      eyebrow="Privacy Center · Legal Terms"
      heroTitle="Terms & Conditions"
      heroSubtitle="Commercial and platform terms governing use of Mofinn websites, APIs, merchant portals, and settlement services."
    >
      <section className="landing-container max-w-4xl py-12 sm:py-16 space-y-6 sm:space-y-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Effective Date: December 1, 2026 · Mofinn Global Payments HQ
        </p>

        <div className="space-y-6">
          {TERMS_SECTIONS.map((sec) => (
            <article
              key={sec.title}
              className="rounded-2xl border border-slate-200 bg-white p-6"
            >
              <h2 className="text-lg font-bold text-[#0A0E1A]">{sec.title}</h2>
              <p className="mt-2.5 text-sm leading-[1.75] text-slate-600">
                {sec.body}
              </p>
            </article>
          ))}
        </div>

        <div className="rounded-2xl border border-indigo-200 bg-[#F5F7FF] p-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm font-medium text-slate-700">
            Questions regarding merchant agreements or compliance schedules?
          </p>
          <Link
            href="/contact"
            className="rounded-xl bg-[#3529FF] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#493EFF]"
          >
            Contact Legal &amp; Compliance
          </Link>
        </div>
      </section>
    </PublicPageShell>
  );
}

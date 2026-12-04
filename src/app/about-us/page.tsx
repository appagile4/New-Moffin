"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Globe2, ShieldCheck, Zap } from "lucide-react";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import { GLOBAL_STATS } from "@/data/landingData";

export default function AboutUsPage() {
  return (
    <PublicPageShell
      eyebrow="Our Business · About Mofinn"
      heroTitle="Built to power frictionless global payments for ambitious merchants"
      heroSubtitle="Mofinn unifies global acquiring, 260+ local payment methods, real-time open banking, and regulated crypto settlement behind one resilient platform."
    >
      {/* Mission & Stats Strip */}
      <section className="landing-container py-[clamp(2.25rem,5.5vh,5rem)] space-y-[clamp(2.5rem,6vh,4rem)]">
        <div className="grid grid-cols-1 gap-8 sm:gap-10 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 sm:space-y-5 lg:col-span-6">
            <h2 className="fluid-subsection-title font-bold tracking-tight text-[#0A0E1A] sm:text-[clamp(1.6rem,2.8vw,2.25rem)]">
              Transforming payments from back-office plumbing into customer loyalty
            </h2>
            <p className="fluid-body-lead text-slate-600">
              Modern commerce spans continents, currencies, and local wallets.
              Mofinn eliminates fragmented PSP integrations by giving enterprises
              and scaling businesses a single orchestration layer for pay-ins,
              treasury payouts, and compliance monitoring.
            </p>
            <p className="fluid-body-lead text-slate-600">
              Headquartered in Dubai with global infrastructure nodes across EMEA,
              APAC, LATAM, and North America, our engineering and risk teams help
              over 150,000 merchants approve more genuine buyers while reducing
              involuntary churn.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 rounded-sm bg-[#3529FF] px-6 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#493EFF]"
              >
                Speak with Sales
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/careers"
                className="inline-flex items-center gap-2 rounded-sm border border-slate-300 px-6 py-3 text-xs font-bold uppercase tracking-wider text-slate-800 hover:bg-slate-50"
              >
                Explore Careers
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
            {GLOBAL_STATS.map((stat) => (
              <div
                key={stat.id}
                className="rounded-2xl border border-indigo-100 bg-[#F5F7FF] p-[clamp(1.15rem,2.6vw,1.75rem)]"
              >
                <p className="fluid-stat-value font-bold text-[#2621F3]">
                  {stat.value}
                </p>
                <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Core Pillars */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: ShieldCheck,
              title: "Security First",
              text: "PCI-DSS Level 1 infrastructure, automated KYT screening, network tokenization, and immutable audit trails built into every ledger update.",
            },
            {
              icon: Globe2,
              title: "Locally Native Everywhere",
              text: "Offer Pix, Alipay, UPI, SEPA Instant, Apple Pay, Google Pay, and cash vouchers through one unified settlement relationship.",
            },
            {
              icon: Zap,
              title: "Real-Time Orchestration",
              text: "Smart cascading recovers soft issuer declines while FCFS liquidity routing ensures fast payout velocity.",
            },
          ].map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-[#2621F3]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-lg font-bold text-slate-900">
                  {pillar.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                  {pillar.text}
                </p>
              </div>
            );
          })}
        </div>

        {/* Leadership Commitments */}
        <div className="rounded-2xl bg-[#050507] p-6 text-white sm:p-10 lg:p-12">
          <h3 className="text-2xl font-bold">Our Global Standards</h3>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              "99.99% API Uptime SLA",
              "Zero Hidden FX Spreads",
              "24/7 Merchant Risk Desk",
              "Transparent Tiered Pricing",
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-sm">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2AD5E8]" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { Mail, MapPin, Phone } from "lucide-react";
import { ContactSection } from "@/components/landing/ContactSection";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import {
  fetchPublicWebsiteBundle,
  subscribePublicWebsiteRealtime,
} from "@/lib/publicWebsiteApi";
import type { WebsiteSettingsRecord } from "@/types/website";

export default function ContactPage() {
  const [step, setStep] = useState<1 | 2>(1);
  const [submitted, setSubmitted] = useState(false);
  const [industry, setIndustry] = useState("");
  const [selectedProducts, setSelectedProducts] = useState<string[]>([
    "Card Processing",
  ]);
  const [settings, setSettings] = useState<WebsiteSettingsRecord | null>(null);

  useEffect(() => {
    let active = true;

    const loadSettings = () => {
      fetchPublicWebsiteBundle()
        .then((res) => {
          if (active && res.settings) setSettings(res.settings);
        })
        .catch(() => undefined);
    };

    loadSettings();
    const unsub = subscribePublicWebsiteRealtime((event) => {
      if (event === "website:settings_updated") {
        loadSettings();
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const supportPhone = (settings?.supportPhone || "+971 58 191 0073").trim();
  const supportEmail = (settings?.supportEmail || "sales@mofinn.com").trim();
  const officeLocation = (
    settings?.officeLocation ||
    "Bin Dasmal Building 1, Office 80 Al Quoz Industrial First, Dubai - UAE"
  ).trim();
  const telHref = `tel:${supportPhone.replace(/[^\d+]/g, "")}`;

  const toggleProduct = useCallback((productTitle: string) => {
    setSelectedProducts((prev) =>
      prev.includes(productTitle)
        ? prev.filter((item) => item !== productTitle)
        : [...prev, productTitle]
    );
  }, []);

  return (
    <PublicPageShell
      eyebrow="Help & Support · Contact Us"
      heroTitle="Let's scale your global payments together"
      heroSubtitle="Reach our merchant solutions architects, settlement specialists, and technical onboarding team."
    >
      <section className="landing-container pt-[clamp(1.5rem,4vh,3rem)]">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-[#F5F7FF] p-5 flex items-start gap-3.5">
            <Phone className="h-5 w-5 text-[#2621F3] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Global Sales Desk
              </p>
              <a
                href={telHref}
                className="mt-1 inline-block text-sm font-semibold text-slate-900 hover:text-[#2477FB] break-words"
              >
                {supportPhone}
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-[#F5F7FF] p-5 flex items-start gap-3.5">
            <Mail className="h-5 w-5 text-[#2621F3] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Merchant Support
              </p>
              <a
                href={`mailto:${supportEmail}`}
                className="mt-1 inline-block text-sm font-semibold text-slate-900 hover:text-[#2477FB] underline decoration-[#2477FB]/30 underline-offset-4 break-all"
              >
                {supportEmail}
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-[#F5F7FF] p-5 flex items-start gap-3.5">
            <MapPin className="h-5 w-5 text-[#2621F3] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Headquarters
              </p>
              <p className="mt-1 text-xs font-medium text-slate-700 break-words">
                {officeLocation}
              </p>
            </div>
          </div>
        </div>
      </section>

      <ContactSection
        step={step}
        onStepChange={setStep}
        submitted={submitted}
        onSubmittedChange={setSubmitted}
        industry={industry}
        onIndustryChange={setIndustry}
        selectedProducts={selectedProducts}
        onToggleProduct={toggleProduct}
        sourcePage="contact"
      />
    </PublicPageShell>
  );
}

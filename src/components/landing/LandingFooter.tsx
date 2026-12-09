"use client";

import {
  AtSign,
  Check,
  Copy,
  Download,
  ExternalLink,
  Instagram,
  Mail,
  MapPin,
  Phone,
  Smartphone,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  fetchPublicWebsiteBundle,
  getPublicAppDownloadUrl,
  subscribePublicWebsiteRealtime,
} from "@/lib/publicWebsiteApi";
import type { WebsiteSettingsRecord } from "@/types/website";

interface LandingFooterProps {
  onNavigateSection?: (sectionId: string) => void;
}

const SERVICES_COL_1 = [
  { label: "Card Processing", href: "/services/card-processing" },
  { label: "Wallets", href: "/services/wallets" },
  { label: "Local Payment Methods", href: "/services/local-payment-methods" },
  { label: "Cash Online", href: "/services/cash-online" },
  { label: "Pay by Bank", href: "/services/pay-by-bank" },
];

const SERVICES_COL_2 = [
  { label: "Pay with Crypto", href: "/services/pay-with-crypto" },
  {
    label: "Payment Acceptance Optimization",
    href: "/services/payment-acceptance-optimization",
  },
  { label: "eCommerce Solutions", href: "/services/ecommerce-solutions" },
  { label: "Crypto Solutions", href: "/services/crypto-solutions" },
];

const FOOTER_INDUSTRIES = [
  { label: "Retail", href: "/industries/retail" },
  { label: "iGaming", href: "/industries/igaming" },
  { label: "Video Gaming", href: "/industries/video-gaming" },
  { label: "Travel & Airlines", href: "/industries/travel-airlines" },
  { label: "Financial Services", href: "/industries/financial-services" },
  { label: "Forex & Crypto", href: "/industries/forex-crypto" },
];

const DEFAULT_SETTINGS: WebsiteSettingsRecord = {
  id: "default",
  instagramUrl: "https://instagram.com",
  threadsUrl: "https://threads.net",
  linkedinUrl: "https://linkedin.com",
  facebookUrl: "https://facebook.com",
  twitterUrl: "https://x.com",
  supportPhone: "+971 58 191 0073",
  supportEmail: "sales@mofinn.com",
  officeLocation:
    "Mofinn Global Payments HQ · Bin Dasmal Building 1, Office 80 Al Quoz Industrial First, Dubai - UAE",
  appBuildFileName: null,
  appBuildOriginalName: null,
  appBuildVersion: null,
  appBuildSizeBytes: null,
  appBuildMimeType: null,
  appBuildNotes: null,
  appBuildUploadedAt: null,
  appBuildAvailable: false,
  updatedAt: "",
};

const formatAppBuildSize = (bytes?: number | null): string | null => {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export function LandingFooter(_props: LandingFooterProps = {}) {
  void _props;
  const [settings, setSettings] =
    useState<WebsiteSettingsRecord>(DEFAULT_SETTINGS);
  const [emailHelperOpen, setEmailHelperOpen] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);

  useEffect(() => {
    let active = true;

    const syncSettings = () => {
      fetchPublicWebsiteBundle()
        .then((bundle) => {
          if (active && bundle.settings) {
            setSettings(bundle.settings);
          }
        })
        .catch(() => undefined);
    };

    syncSettings();
    const unsub = subscribePublicWebsiteRealtime((event) => {
      if (event === "website:settings_updated") {
        syncSettings();
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const socialItems = [
    {
      label: "Instagram",
      href: settings.instagramUrl,
      content: <Instagram className="h-4.5 w-4.5" />,
      textClass: "",
    },
    {
      label: "Threads",
      href: settings.threadsUrl,
      content: <AtSign className="h-4.5 w-4.5" />,
      textClass: "",
    },
    {
      label: "LinkedIn",
      href: settings.linkedinUrl,
      content: "in",
      textClass: "text-[13px] font-bold",
    },
    {
      label: "Facebook",
      href: settings.facebookUrl,
      content: "f",
      textClass: "text-[14px] font-bold",
    },
    {
      label: "X",
      href: settings.twitterUrl,
      content: "𝕏",
      textClass: "text-[14px] font-bold",
    },
  ];

  const cleanPhone = (settings.supportPhone || DEFAULT_SETTINGS.supportPhone).trim();
  const cleanEmail = (settings.supportEmail || DEFAULT_SETTINGS.supportEmail).trim();
  const cleanAddress = (
    settings.officeLocation || DEFAULT_SETTINGS.officeLocation
  ).trim();
  const telHref = `tel:${cleanPhone.replace(/[^\d+]/g, "")}`;
  const mailtoHref = `mailto:${cleanEmail}`;
  const gmailComposeHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    cleanEmail
  )}`;

  const handleCopyEmail = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(cleanEmail).then(() => {
        setEmailCopied(true);
        window.setTimeout(() => setEmailCopied(false), 2000);
      });
    }
  };

  return (
    <div className="bg-white pt-4">
      <footer className="rounded-t-[24px] sm:rounded-t-[28px] border-t-[3px] border-[#0CD5EA] bg-[#040406] text-slate-300">
        <div className="landing-container pt-[clamp(2.25rem,5vh,3.5rem)] pb-[clamp(1.75rem,4vh,2.5rem)]">
          {/* Upper 5-Column Directory */}
          <div className="grid grid-cols-1 gap-8 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-12 lg:gap-9">
            {/* OUR BUSINESS */}
            <div className="lg:col-span-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                OUR BUSINESS
              </h3>
              <ul className="mt-4 sm:mt-5 space-y-2.5 sm:space-y-3 text-[13px]">
                <li>
                  <Link
                    href="/about-us"
                    className="text-slate-300 transition-colors hover:text-cyan-300"
                  >
                    About Us
                  </Link>
                </li>
                <li>
                  <Link
                    href="/careers"
                    className="text-slate-300 transition-colors hover:text-cyan-300"
                  >
                    Careers
                  </Link>
                </li>
                <li>
                  <Link
                    href="/news-insights"
                    className="text-slate-300 transition-colors hover:text-cyan-300"
                  >
                    News &amp; Insights
                  </Link>
                </li>
              </ul>
            </div>

            {/* SERVICES & SOLUTIONS (2 Sub-columns matching design) */}
            <div className="min-[420px]:col-span-2 lg:col-span-4">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                SERVICES &amp; SOLUTIONS
              </h3>
              <div className="mt-4 sm:mt-5 grid grid-cols-1 gap-x-6 gap-y-2.5 text-[13px] sm:grid-cols-2">
                <ul className="space-y-2.5">
                  {SERVICES_COL_1.map((service) => (
                    <li key={service.href}>
                      <Link
                        href={service.href}
                        className="text-left text-slate-300 transition-colors hover:text-cyan-300"
                      >
                        {service.label}
                      </Link>
                    </li>
                  ))}
                </ul>
                <ul className="space-y-2.5">
                  {SERVICES_COL_2.map((service) => (
                    <li key={service.href}>
                      <Link
                        href={service.href}
                        className="text-left text-slate-300 transition-colors hover:text-cyan-300"
                      >
                        {service.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* INDUSTRIES */}
            <div className="lg:col-span-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                INDUSTRIES
              </h3>
              <ul className="mt-4 sm:mt-5 space-y-2.5 sm:space-y-3 text-[13px]">
                {FOOTER_INDUSTRIES.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="text-left text-slate-300 transition-colors hover:text-cyan-300"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* HELP & SUPPORT */}
            <div className="lg:col-span-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                HELP &amp; SUPPORT
              </h3>
              <ul className="mt-4 sm:mt-5 space-y-2.5 sm:space-y-3 text-[13px]">
                <li>
                  <Link
                    href="/contact"
                    className="text-slate-300 transition-colors hover:text-cyan-300"
                  >
                    Contact
                  </Link>
                </li>
                <li>
                  <Link
                    href="/support"
                    className="text-slate-300 transition-colors hover:text-cyan-300"
                  >
                    Support
                  </Link>
                </li>
                <li>
                  <Link
                    href="/admin"
                    className="text-slate-300 transition-colors hover:text-cyan-300"
                  >
                    Admin Console
                  </Link>
                </li>
              </ul>
            </div>

            {/* PRIVACY CENTER */}
            <div className="lg:col-span-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                PRIVACY CENTER
              </h3>
              <ul className="mt-4 sm:mt-5 space-y-2.5 sm:space-y-3 text-[13px]">
                <li>
                  <Link
                    href="/privacy-settings"
                    className="text-slate-300 transition-colors hover:text-cyan-300"
                  >
                    Privacy Settings
                  </Link>
                </li>
                <li>
                  <Link
                    href="/cookie-notice"
                    className="text-slate-300 transition-colors hover:text-cyan-300"
                  >
                    Cookie Notice
                  </Link>
                </li>
                <li>
                  <Link
                    href="/terms-and-conditions"
                    className="text-slate-300 transition-colors hover:text-cyan-300"
                  >
                    Terms &amp; Conditions
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Lower Bar: Social Links & Contact Us */}
          <div className="mt-12 sm:mt-14 flex flex-col justify-between gap-8 border-t border-white/8 pt-8 sm:pt-9 md:flex-row md:items-end">
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                OUR SOCIAL LINKS
              </h4>
              <div className="mt-3.5 flex flex-wrap items-center gap-3">
                {socialItems.map((social) => {
                  const activeUrl = social.href?.trim();
                  return activeUrl ? (
                    <a
                      key={social.label}
                      href={activeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={social.label}
                      className={`flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#121318] text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white ${social.textClass}`}
                    >
                      {social.content}
                    </a>
                  ) : (
                    <Link
                      key={social.label}
                      href="/contact"
                      aria-label={social.label}
                      className={`flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#121318] text-slate-400 transition-colors hover:border-cyan-400/50 hover:text-white ${social.textClass}`}
                    >
                      {social.content}
                    </Link>
                  );
                })}
              </div>

              <div className="mt-6 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#0CD5EA]">
                  <MapPin className="h-4 w-4 shrink-0" />
                  <span>Location</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-500 max-w-md">
                  {cleanAddress}
                </p>
              </div>
            </div>

            <div className="flex flex-col md:items-end">
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  CONTACT US
                </h4>
                <div className="mt-3.5 flex flex-wrap items-center gap-x-6 gap-y-3 text-[13px] text-slate-300">
                  <a
                    href={telHref}
                    title={`Call ${cleanPhone}`}
                    className="inline-flex items-center gap-2 transition-colors hover:text-white"
                  >
                    <Phone className="h-4 w-4 shrink-0 text-[#0CD5EA]" />
                    <span>{cleanPhone}</span>
                  </a>
                  <a
                    href={mailtoHref}
                    onClick={() => {
                      setEmailHelperOpen(true);
                      setEmailCopied(false);
                    }}
                    title={`Open Email client for ${cleanEmail}`}
                    className="inline-flex items-center gap-2 break-all transition-colors hover:text-white cursor-pointer"
                  >
                    <Mail className="h-4 w-4 shrink-0 text-[#0CD5EA]" />
                    <span className="underline decoration-white/25 underline-offset-4 hover:decoration-[#0CD5EA]">
                      {cleanEmail}
                    </span>
                  </a>
                </div>
                {emailHelperOpen && (
                  <div className="mt-2.5 inline-flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#121318] px-3 py-1.5 text-[11px] text-slate-300">
                    <span className="text-slate-400">
                      Didn&apos;t open?
                    </span>
                    <a
                      href={gmailComposeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#0CD5EA] hover:underline"
                    >
                      Open in Gmail
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <span className="text-slate-600">·</span>
                    <button
                      type="button"
                      onClick={handleCopyEmail}
                      className="inline-flex items-center gap-1 font-semibold text-slate-200 hover:text-white cursor-pointer"
                    >
                      {emailCopied ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmailHelperOpen(false)}
                      aria-label="Close email options"
                      className="ml-1 rounded p-0.5 text-slate-500 hover:text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-6 flex flex-col gap-1.5 md:items-end">
                {settings.appBuildAvailable ? (
                  <a
                    href={getPublicAppDownloadUrl(
                      settings.appBuildUploadedAt || settings.appBuildFileName
                    )}
                    download={settings.appBuildOriginalName || undefined}
                    className="group inline-flex w-full sm:w-auto items-center justify-center sm:justify-start gap-3 rounded-xl border border-[#0CD5EA]/40 bg-gradient-to-r from-[#2621F3]/90 via-[#1E3A8A]/90 to-[#0891B2]/90 px-4 py-2.5 text-left text-white shadow-lg shadow-cyan-950/30 transition-all hover:border-[#0CD5EA] hover:brightness-110"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-[#0CD5EA] transition-transform group-hover:scale-105">
                      <Download className="h-4 w-4" />
                    </span>
                    <span className="flex flex-col leading-tight">
                      <span className="text-xs font-bold tracking-wide">
                        Download Mofinn App
                      </span>
                      <span className="text-[11px] text-cyan-100/80">
                        {[
                          settings.appBuildVersion
                            ? `v${settings.appBuildVersion}`
                            : null,
                          formatAppBuildSize(settings.appBuildSizeBytes),
                          settings.appBuildOriginalName
                            ?.split(".")
                            .pop()
                            ?.toUpperCase() || "APK",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    title="Mobile app build will be available soon"
                    className="inline-flex w-full sm:w-auto cursor-not-allowed items-center justify-center sm:justify-start gap-2.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-medium text-slate-400 opacity-75"
                  >
                    <Smartphone className="h-4 w-4 shrink-0 text-slate-500" />
                    <span>Download Mofinn App · Coming Soon</span>
                  </button>
                )}
              </div>

              <p className="mt-6 text-xs text-slate-500">
                Copyright © 2026. All Rights Reserved
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

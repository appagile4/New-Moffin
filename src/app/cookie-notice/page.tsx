import Link from "next/link";
import { PublicPageShell } from "@/components/landing/PublicPageShell";

const COOKIE_INVENTORY = [
  {
    name: "moffin_admin_token / moffin_admin_refresh",
    category: "Strictly Necessary",
    purpose:
      "Authenticates authorized SuperAdmin portal sessions securely via HttpOnly SameSite cookies.",
    retention: "1 hour – 30 days",
  },
  {
    name: "moffin_blogger_token",
    category: "Strictly Necessary",
    purpose:
      "Maintains authenticated editorial sessions for /blogger-login writers without exposing JWTs in URLs.",
    retention: "7 days",
  },
  {
    name: "moffin_privacy_preferences",
    category: "Preferences (localStorage)",
    purpose:
      "Stores your cookie & telemetry consent choices configured under Privacy Settings.",
    retention: "Persistent until cleared",
  },
  {
    name: "io / Socket.IO Transport",
    category: "Functional & Real-Time",
    purpose:
      "Delivers live website updates, blog releases, and inquiry status refreshes seamlessly.",
    retention: "Session",
  },
];

export default function CookieNoticePage() {
  return (
    <PublicPageShell
      eyebrow="Privacy Center · Cookie Notice"
      heroTitle="Cookie Notice"
      heroSubtitle="Transparent overview of how Mofinn uses essential security cookies and local storage technologies."
    >
      <section className="landing-container max-w-5xl py-12 sm:py-16 space-y-8 sm:space-y-10">
        <div className="space-y-4 text-sm leading-[1.8] text-slate-600">
          <p>
            Last updated: December 2026. Mofinn Global Payments HQ uses essential
            session cookies and browser storage strictly to ensure authenticated
            portal security, real-time data synchronization, and consistent web
            performance.
          </p>
          <p>
            You may review or adjust optional analytics and preference settings at
            any time inside our{" "}
            <Link
              href="/privacy-settings"
              className="font-bold text-[#3529FF] hover:underline"
            >
              Privacy Settings
            </Link>{" "}
            center.
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Storage / Cookie</th>
                  <th className="px-5 py-3.5">Category</th>
                  <th className="px-5 py-3.5">Purpose</th>
                  <th className="px-5 py-3.5">Retention</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {COOKIE_INVENTORY.map((row) => (
                  <tr key={row.name}>
                    <td className="px-5 py-4 font-mono font-semibold text-slate-900">
                      {row.name}
                    </td>
                    <td className="px-5 py-4 font-semibold text-[#2621F3]">
                      {row.category}
                    </td>
                    <td className="px-5 py-4 text-slate-600">{row.purpose}</td>
                    <td className="px-5 py-4 text-slate-500 whitespace-nowrap">
                      {row.retention}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}

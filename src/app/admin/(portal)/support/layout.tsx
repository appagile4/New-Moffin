"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const SUPPORT_ADMIN_TABS = [
  { href: "/admin/support", label: "Control Overview" },
  { href: "/admin/support/staff", label: "Support Staff" },
  { href: "/admin/support/permissions", label: "Permissions Matrix" },
  { href: "/admin/support/tickets", label: "All Complaints" },
  { href: "/admin/support/live-chat", label: "Live Chat Monitor" },
  { href: "/admin/support/financial-audit", label: "Financial Audit" },
  { href: "/admin/support/vendor-history", label: "Vendor History" },
  { href: "/admin/support/analytics", label: "Analytics & SLA" },
  { href: "/admin/support/settings", label: "SLA & Settings" },
];

export default function AdminSupportCenterLayout({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="space-y-4">
      <div className="glass-panel flex items-center gap-1.5 overflow-x-auto rounded-2xl p-2">
        {SUPPORT_ADMIN_TABS.map((tab) => {
          const active =
            tab.href === "/admin/support"
              ? pathname === "/admin/support"
              : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-[#132243] text-white shadow-2xs"
                  : "text-slate-600 hover:bg-white/80 hover:text-[#132243]"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      <div>{children}</div>
    </div>
  );
}

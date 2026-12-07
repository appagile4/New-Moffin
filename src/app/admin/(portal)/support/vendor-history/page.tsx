"use client";

import { Suspense, useState } from "react";
import { ActivityAuditFeed } from "@/components/support/ActivityAuditFeed";
import { VendorSupportDirectoryView } from "@/components/support/VendorSupportDirectoryView";

export default function AdminVendorHistoryPage() {
  const [mode, setMode] = useState<"profiles" | "logs">("profiles");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-[#132243]/10 bg-white px-5 py-3">
        <div>
          <h2 className="text-sm font-bold text-[#132243]">
            Vendor Activity &amp; Chronological Audit History
          </h2>
          <p className="text-xs text-slate-500">
            Inspect vendor onboarding logs, top-ups, withdrawals, KYC events, and ticket trails.
          </p>
        </div>

        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMode("profiles")}
            className={`rounded-lg px-3 py-1.5 ${
              mode === "profiles" ? "bg-white text-[#132243] shadow-2xs" : "text-slate-600"
            }`}
          >
            Vendor Profiles
          </button>
          <button
            type="button"
            onClick={() => setMode("logs")}
            className={`rounded-lg px-3 py-1.5 ${
              mode === "logs" ? "bg-white text-[#132243] shadow-2xs" : "text-slate-600"
            }`}
          >
            Global Audit Feed
          </button>
        </div>
      </div>

      {mode === "profiles" ? (
        <Suspense
          fallback={
            <div className="p-8 text-xs text-slate-500">
              Loading vendor directory...
            </div>
          }
        >
          <VendorSupportDirectoryView
            actorMode="admin"
            chatBasePath="/admin/support/live-chat"
          />
        </Suspense>
      ) : (
        <ActivityAuditFeed actorMode="admin" />
      )}
    </div>
  );
}

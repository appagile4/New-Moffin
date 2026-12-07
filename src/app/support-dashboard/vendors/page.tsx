"use client";

import { Suspense } from "react";
import { VendorSupportDirectoryView } from "@/components/support/VendorSupportDirectoryView";

export default function SupportVendorsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-xs text-slate-500">
          Loading vendors directory...
        </div>
      }
    >
      <VendorSupportDirectoryView
        actorMode="support_staff"
        chatBasePath="/support-dashboard/live-chat"
      />
    </Suspense>
  );
}

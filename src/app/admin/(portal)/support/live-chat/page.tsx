"use client";

import { Suspense } from "react";
import { LiveChatWorkspace } from "@/components/support/LiveChatWorkspace";

export default function AdminSupportLiveChatPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading Live Chat Monitor...
        </div>
      }
    >
      <LiveChatWorkspace
        actorMode="admin"
        canAssign
        canInternalNote
        ticketBasePath="/admin/support/tickets"
        vendorBasePath="/admin/support/vendor-history"
        customerBasePath="/admin/users"
      />
    </Suspense>
  );
}

"use client";

import { Suspense } from "react";
import { LiveChatWorkspace } from "@/components/support/LiveChatWorkspace";
import { useSupportAuth } from "@/components/support/SupportShell";

function LiveChatInner() {
  const { hasPermission } = useSupportAuth();
  return (
    <LiveChatWorkspace
      actorMode="support_staff"
      canAssign={hasPermission("tickets.assign")}
      canInternalNote={hasPermission("tickets.add_internal_notes")}
      ticketBasePath="/support-dashboard/tickets"
      vendorBasePath="/support-dashboard/vendors"
      customerBasePath="/support-dashboard/customers"
    />
  );
}

export default function SupportStaffLiveChatPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading Live Chat Workspace...
        </div>
      }
    >
      <LiveChatInner />
    </Suspense>
  );
}

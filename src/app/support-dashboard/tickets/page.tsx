"use client";

import { TicketsBoard } from "@/components/support/TicketsBoard";

export default function SupportStaffTicketsPage() {
  return (
    <TicketsBoard
      actorMode="support_staff"
      baseHref="/support-dashboard/tickets"
      chatHref="/support-dashboard/live-chat"
    />
  );
}

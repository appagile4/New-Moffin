"use client";

import { TicketsBoard } from "@/components/support/TicketsBoard";

export default function AdminSupportTicketsPage() {
  return (
    <TicketsBoard
      actorMode="admin"
      baseHref="/admin/support/tickets"
      chatHref="/admin/support/live-chat"
    />
  );
}

"use client";

import { useParams } from "next/navigation";
import { TicketDetailView } from "@/components/support/TicketDetailView";

export default function AdminSupportTicketDetailPage() {
  const params = useParams<{ id: string }>();

  return (
    <TicketDetailView
      ticketId={params.id}
      actorMode="admin"
      backHref="/admin/support/tickets"
      chatBaseHref="/admin/support/live-chat"
      canAssign
      canEscalate
      canChangeStatus
      canInternalNote
    />
  );
}

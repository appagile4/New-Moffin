"use client";

import { useParams } from "next/navigation";
import { useSupportAuth } from "@/components/support/SupportShell";
import { TicketDetailView } from "@/components/support/TicketDetailView";

export default function SupportStaffTicketDetailPage() {
  const params = useParams<{ id: string }>();
  const { hasPermission, hasAnyPermission } = useSupportAuth();

  return (
    <TicketDetailView
      ticketId={params.id}
      actorMode="support_staff"
      backHref="/support-dashboard/tickets"
      chatBaseHref="/support-dashboard/live-chat"
      canAssign={hasAnyPermission("tickets.assign", "customer.assign_tickets")}
      canEscalate={hasAnyPermission(
        "tickets.escalate",
        "customer.escalate_complaints",
        "financial.escalate_disputes"
      )}
      canChangeStatus={hasAnyPermission(
        "tickets.change_status",
        "tickets.manage_assigned",
        "customer.close_complaints"
      )}
      canInternalNote={hasPermission("tickets.add_internal_notes")}
    />
  );
}

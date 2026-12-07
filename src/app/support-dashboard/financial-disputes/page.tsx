"use client";

import { FinancialOperationsConsole } from "@/components/support/FinancialOperationsConsole";
import { useSupportAuth } from "@/components/support/SupportShell";

export default function SupportFinancialDisputesPage() {
  const { hasPermission } = useSupportAuth();

  return (
    <FinancialOperationsConsole
      actorMode="support_staff"
      canReview={hasPermission("financial.review_requests")}
      canExecute={hasPermission("financial.execute_payments")}
      canReconcile={hasPermission("financial.reconcile_payments")}
    />
  );
}

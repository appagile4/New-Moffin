"use client";

import { FinancialOperationsConsole } from "@/components/support/FinancialOperationsConsole";

export default function AdminFinancialAuditPage() {
  return (
    <FinancialOperationsConsole
      actorMode="admin"
      canReview
      canExecute
      canReconcile
    />
  );
}

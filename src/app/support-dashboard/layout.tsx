import type { ReactNode } from "react";
import { SupportShell } from "@/components/support/SupportShell";

export default function SupportDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <SupportShell>{children}</SupportShell>;
}

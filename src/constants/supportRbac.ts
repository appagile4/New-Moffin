import type {
  SupportPermissionCategory,
  SupportTicketCategory,
  SupportTicketPriority,
} from "@prisma/client";

export const SUPPORT_PERMISSIONS_CATALOG: Array<{
  key: string;
  category: SupportPermissionCategory;
  label: string;
  description: string;
  isSensitive?: boolean;
}> = [
  // A. Customer Support
  {
    key: "customer.view_profile",
    category: "CUSTOMER_SUPPORT",
    label: "View customer profiles",
    description: "Inspect registered customer accounts, balance, and contact details.",
  },
  {
    key: "customer.view_complaints",
    category: "CUSTOMER_SUPPORT",
    label: "View customer complaints",
    description: "Read complaints and support tickets filed by customers.",
  },
  {
    key: "customer.reply",
    category: "CUSTOMER_SUPPORT",
    label: "Reply to customers",
    description: "Post public ticket replies visible to customer requesters.",
  },
  {
    key: "customer.live_chat",
    category: "CUSTOMER_SUPPORT",
    label: "Start customer live chats",
    description: "Join, initiate, and respond in real-time customer conversations.",
  },
  {
    key: "customer.view_orders",
    category: "CUSTOMER_SUPPORT",
    label: "View customer order history",
    description: "Inspect customer transactions and FCFS vendor order allocations.",
  },
  {
    key: "customer.assign_tickets",
    category: "CUSTOMER_SUPPORT",
    label: "Assign customer tickets",
    description: "Assign or transfer customer tickets to eligible staff.",
  },
  {
    key: "customer.close_complaints",
    category: "CUSTOMER_SUPPORT",
    label: "Close customer complaints",
    description: "Resolve and close handled customer tickets.",
  },
  {
    key: "customer.escalate_complaints",
    category: "CUSTOMER_SUPPORT",
    label: "Escalate customer complaints",
    description: "Escalate unresolved or urgent customer issues to senior tiers.",
  },

  // B. Vendor Support
  {
    key: "vendor.view_profile",
    category: "VENDOR_SUPPORT",
    label: "View vendor profiles",
    description: "Inspect vendor profile, verification status, bank/wallet summary, and tiers.",
  },
  {
    key: "vendor.view_complaints",
    category: "VENDOR_SUPPORT",
    label: "View vendor complaints",
    description: "Read complaints and disputes filed by or referencing vendors.",
  },
  {
    key: "vendor.view_transactions",
    category: "VENDOR_SUPPORT",
    label: "View vendor transaction history",
    description: "View vendor top-ups, wallet credits, orders, and payouts.",
  },
  {
    key: "vendor.view_proofs",
    category: "VENDOR_SUPPORT",
    label: "View vendor payment proofs",
    description: "Access submitted payment proof evidence and confirmation UTRs.",
  },
  {
    key: "vendor.communicate",
    category: "VENDOR_SUPPORT",
    label: "Communicate with vendors",
    description: "Reply to vendor tickets and participate in vendor live chats.",
  },
  {
    key: "vendor.review_documents",
    category: "VENDOR_SUPPORT",
    label: "Review vendor-submitted documents",
    description: "View KYC identity and business verification files uploaded by vendors.",
  },
  {
    key: "vendor.view_activity_logs",
    category: "VENDOR_SUPPORT",
    label: "View vendor activity logs",
    description: "Inspect complete chronological vendor operational & login activity timelines.",
  },

  // C. Financial Operations
  {
    key: "financial.view_requests",
    category: "FINANCIAL_OPERATIONS",
    label: "View payment requests",
    description: "List and inspect top-up and withdrawal financial requests.",
  },
  {
    key: "financial.view_proofs",
    category: "FINANCIAL_OPERATIONS",
    label: "View financial payment proofs",
    description: "Open signed proof previews/downloads for payment disputes and confirmations.",
    isSensitive: true,
  },
  {
    key: "financial.view_approval_history",
    category: "FINANCIAL_OPERATIONS",
    label: "View payment approval history",
    description: "Read historical payment approval and rejection audit events.",
  },
  {
    key: "financial.view_transfers",
    category: "FINANCIAL_OPERATIONS",
    label: "View payment transfer records",
    description: "Inspect transfer references, bank/wallet destinations, and payout logs.",
  },
  {
    key: "financial.view_confirmations",
    category: "FINANCIAL_OPERATIONS",
    label: "View amount received confirmations",
    description: "View vendor/client amount-received confirmations and discrepancies.",
  },
  {
    key: "financial.verify_evidence",
    category: "FINANCIAL_OPERATIONS",
    label: "Verify transaction evidence",
    description: "Verify UTR references, evidence authenticity, and append audit verification notes.",
    isSensitive: true,
  },
  {
    key: "financial.escalate_disputes",
    category: "FINANCIAL_OPERATIONS",
    label: "Escalate financial disputes",
    description: "Escalate payment mismatches or missing confirmations to SuperAdmin.",
    isSensitive: true,
  },
  {
    key: "financial.review_requests",
    category: "FINANCIAL_OPERATIONS",
    label: "Approve / reject financial review stage",
    description: "Perform first-line financial request review/approval (strictly separate from payment execution).",
    isSensitive: true,
  },
  {
    key: "financial.execute_payments",
    category: "FINANCIAL_OPERATIONS",
    label: "Execute payment transfers",
    description: "Record payment transfer execution & reference proof (cannot self-approve same request).",
    isSensitive: true,
  },
  {
    key: "financial.reconcile_payments",
    category: "FINANCIAL_OPERATIONS",
    label: "Complete payment reconciliation",
    description: "Finalize payment reconciliation after recipient confirmation (restricted to Senior Finance / SuperAdmin).",
    isSensitive: true,
  },

  // D. Complaint Management
  {
    key: "tickets.view_all",
    category: "COMPLAINT_MANAGEMENT",
    label: "View all complaints",
    description: "Access unassigned and team-wide complaints instead of only assigned tickets.",
  },
  {
    key: "tickets.manage_assigned",
    category: "COMPLAINT_MANAGEMENT",
    label: "Manage assigned complaints",
    description: "Work on and update tickets directly assigned to the staff member.",
  },
  {
    key: "tickets.change_status",
    category: "COMPLAINT_MANAGEMENT",
    label: "Change ticket status",
    description: "Transition ticket workflow status across open, waiting, resolved, or reopened states.",
  },
  {
    key: "tickets.assign",
    category: "COMPLAINT_MANAGEMENT",
    label: "Assign complaints to another staff member",
    description: "Reassign or route tickets and conversations to peers.",
  },
  {
    key: "tickets.add_internal_notes",
    category: "COMPLAINT_MANAGEMENT",
    label: "Add internal notes",
    description: "Record staff-only internal investigation notes hidden from customers and vendors.",
  },
  {
    key: "tickets.escalate",
    category: "COMPLAINT_MANAGEMENT",
    label: "Escalate complaints",
    description: "Raise complaint escalation level and priority with mandatory reason.",
  },

  // E. Administrative Permissions
  {
    key: "admin.view_analytics",
    category: "ADMINISTRATIVE",
    label: "View support analytics",
    description: "Access SLA metrics, resolution times, CSAT scores, and team KPIs.",
    isSensitive: true,
  },
  {
    key: "admin.view_staff_activity",
    category: "ADMINISTRATIVE",
    label: "View staff activity",
    description: "Monitor peer workload, active sessions, and resolution metrics.",
    isSensitive: true,
  },
  {
    key: "admin.view_audit_logs",
    category: "ADMINISTRATIVE",
    label: "View audit logs",
    description: "Inspect immutable platform support and financial audit logs.",
    isSensitive: true,
  },
  {
    key: "admin.export_reports",
    category: "ADMINISTRATIVE",
    label: "Export reports",
    description: "Generate and download CSV analytical reports.",
    isSensitive: true,
  },
  {
    key: "admin.manage_settings",
    category: "ADMINISTRATIVE",
    label: "Manage support settings",
    description: "Configure SLA thresholds, auto-assignment rules, and media limits.",
    isSensitive: true,
  },
];

export const ALL_SUPPORT_PERMISSION_KEYS = new Set(
  SUPPORT_PERMISSIONS_CATALOG.map((item) => item.key)
);

export const DEFAULT_SUPPORT_DEPARTMENTS = [
  {
    code: "CUSTOMER_SUPPORT",
    name: "Customer Support",
    description: "Handles customer order, refund, payment, and account inquiries.",
  },
  {
    code: "VENDOR_SUPPORT",
    name: "Vendor Support",
    description: "Supports merchants on KYC, top-ups, settlement banks, and disputes.",
  },
  {
    code: "FINANCIAL_OPS",
    name: "Financial Operations",
    description: "Investigates payment confirmations, payout evidence, and reconciliations.",
  },
  {
    code: "ESCALATION_DESK",
    name: "Escalation & Trust Desk",
    description: "Senior resolution desk handling SLA breaches, escalations, and overrides.",
  },
] as const;

export const DEFAULT_SUPPORT_ROLES: Array<{
  code: string;
  name: string;
  description: string;
  departmentCode: string;
  permissions: string[];
}> = [
  {
    code: "CUSTOMER_AGENT",
    name: "Customer Support Specialist",
    description: "Handles assigned customer tickets and live chat.",
    departmentCode: "CUSTOMER_SUPPORT",
    permissions: [
      "customer.view_profile",
      "customer.view_complaints",
      "customer.reply",
      "customer.live_chat",
      "customer.view_orders",
      "customer.close_complaints",
      "customer.escalate_complaints",
      "tickets.manage_assigned",
      "tickets.change_status",
      "tickets.add_internal_notes",
      "tickets.escalate",
    ],
  },
  {
    code: "VENDOR_AGENT",
    name: "Vendor Support Specialist",
    description: "Supports assigned vendor accounts, proofs, KYC review visibility, and chats.",
    departmentCode: "VENDOR_SUPPORT",
    permissions: [
      "vendor.view_profile",
      "vendor.view_complaints",
      "vendor.view_transactions",
      "vendor.view_proofs",
      "vendor.communicate",
      "vendor.review_documents",
      "vendor.view_activity_logs",
      "tickets.manage_assigned",
      "tickets.change_status",
      "tickets.add_internal_notes",
      "tickets.escalate",
    ],
  },
  {
    code: "FINANCIAL_ANALYST",
    name: "Financial Operations Verifier",
    description: "Verifies payment proofs & investigates disputes (cannot self-execute payments).",
    departmentCode: "FINANCIAL_OPS",
    permissions: [
      "vendor.view_profile",
      "vendor.view_transactions",
      "vendor.view_proofs",
      "vendor.view_activity_logs",
      "customer.view_profile",
      "customer.view_orders",
      "financial.view_requests",
      "financial.view_proofs",
      "financial.view_approval_history",
      "financial.view_transfers",
      "financial.view_confirmations",
      "financial.verify_evidence",
      "financial.escalate_disputes",
      "financial.review_requests",
      "tickets.view_all",
      "tickets.manage_assigned",
      "tickets.change_status",
      "tickets.add_internal_notes",
      "tickets.escalate",
    ],
  },
  {
    code: "SUPPORT_LEAD",
    name: "Support Team Lead",
    description: "Cross-queue supervisor with assignment, escalation, and analytics access.",
    departmentCode: "ESCALATION_DESK",
    permissions: [
      "customer.view_profile",
      "customer.view_complaints",
      "customer.reply",
      "customer.live_chat",
      "customer.view_orders",
      "customer.assign_tickets",
      "customer.close_complaints",
      "customer.escalate_complaints",
      "vendor.view_profile",
      "vendor.view_complaints",
      "vendor.view_transactions",
      "vendor.view_proofs",
      "vendor.communicate",
      "vendor.review_documents",
      "vendor.view_activity_logs",
      "financial.view_requests",
      "financial.view_proofs",
      "financial.view_approval_history",
      "financial.view_transfers",
      "financial.view_confirmations",
      "financial.escalate_disputes",
      "tickets.view_all",
      "tickets.manage_assigned",
      "tickets.change_status",
      "tickets.assign",
      "tickets.add_internal_notes",
      "tickets.escalate",
      "admin.view_analytics",
      "admin.view_staff_activity",
    ],
  },
];

export const DEFAULT_SUPPORT_SLAS: Array<{
  name: string;
  priority: SupportTicketPriority;
  firstResponseMinutes: number;
  resolutionMinutes: number;
  escalationAfterMinutes: number;
}> = [
  {
    name: "Critical Financial / Outage SLA",
    priority: "CRITICAL",
    firstResponseMinutes: 15,
    resolutionMinutes: 120,
    escalationAfterMinutes: 30,
  },
  {
    name: "Urgent SLA",
    priority: "URGENT",
    firstResponseMinutes: 30,
    resolutionMinutes: 240,
    escalationAfterMinutes: 90,
  },
  {
    name: "High Priority SLA",
    priority: "HIGH",
    firstResponseMinutes: 60,
    resolutionMinutes: 480,
    escalationAfterMinutes: 180,
  },
  {
    name: "Normal SLA",
    priority: "NORMAL",
    firstResponseMinutes: 240,
    resolutionMinutes: 1440,
    escalationAfterMinutes: 720,
  },
  {
    name: "Low Priority SLA",
    priority: "LOW",
    firstResponseMinutes: 480,
    resolutionMinutes: 2880,
    escalationAfterMinutes: 1440,
  },
];

export const FINANCIAL_DISPUTE_CATEGORIES = new Set<SupportTicketCategory>([
  "PAYMENT_ISSUE",
  "REFUND_REQUEST",
  "PAYMENT_NOT_RECEIVED",
  "PAYMENT_PROOF_ISSUE",
  "ORDER_DISPUTE",
  "TRANSACTION_DISPUTE",
]);

export const CUSTOMER_TICKET_CATEGORIES: SupportTicketCategory[] = [
  "ORDER_ISSUE",
  "PAYMENT_ISSUE",
  "REFUND_REQUEST",
  "VENDOR_COMMUNICATION",
  "PRODUCT_SERVICE_ISSUE",
  "ACCOUNT_ISSUE",
  "TECHNICAL_ISSUE",
  "OTHER",
];

export const VENDOR_TICKET_CATEGORIES: SupportTicketCategory[] = [
  "PAYMENT_NOT_RECEIVED",
  "PAYMENT_PROOF_ISSUE",
  "ACCOUNT_VERIFICATION",
  "ORDER_DISPUTE",
  "CUSTOMER_COMPLAINT",
  "TRANSACTION_DISPUTE",
  "PLATFORM_TECHNICAL_ISSUE",
  "OTHER",
];

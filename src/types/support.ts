export type SupportActorMode = "support_staff" | "admin" | "vendor" | "client";

export type SupportPresenceStatus = "ONLINE" | "BUSY" | "AWAY" | "OFFLINE";
export type SupportStaffStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED";
export type SupportRequesterRole = "CUSTOMER" | "VENDOR";
export type SupportTicketStatus =
  | "NEW"
  | "OPEN"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "WAITING_FOR_CUSTOMER"
  | "WAITING_FOR_VENDOR"
  | "WAITING_FOR_FINANCE"
  | "ESCALATED"
  | "RESOLVED"
  | "CLOSED"
  | "REOPENED";
export type SupportTicketPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT" | "CRITICAL";

export type FinancialTimelineStatus =
  | "REQUESTED"
  | "PROOF_SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "PAYMENT_PROCESSING"
  | "PAYMENT_SENT"
  | "AWAITING_VENDOR_CONFIRMATION"
  | "VENDOR_CONFIRMED"
  | "CONFIRMATION_DISPUTED"
  | "RECONCILIATION_COMPLETE";

export interface SupportDepartment {
  id: string;
  code: string;
  name: string;
  description?: string | null;
}

export interface SupportRole {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  permissions?: Array<{ permission: { id: string; key: string } }>;
}

export interface SupportPermissionItem {
  id: string;
  key: string;
  category:
    | "CUSTOMER_SUPPORT"
    | "VENDOR_SUPPORT"
    | "FINANCIAL_OPERATIONS"
    | "COMPLAINT_MANAGEMENT"
    | "ADMINISTRATIVE";
  label: string;
  description?: string | null;
  isSensitive?: boolean;
}

export interface SupportStaffRecord {
  id: string;
  staffCode: string;
  name: string;
  email: string;
  departmentId?: string | null;
  roleId?: string | null;
  department?: SupportDepartment | null;
  role?: SupportRole | null;
  assignedCategories: string[];
  status: SupportStaffStatus;
  isActive: boolean;
  mfaEnabled: boolean;
  maxConcurrentTickets: number;
  availabilityStatus: SupportPresenceStatus;
  lastActiveAt?: string | null;
  lastLoginAt?: string | null;
  createdAt?: string;
  effectivePermissions?: string[];
  _count?: {
    assignedTickets?: number;
    assignedConversations?: number;
  };
}

export interface SupportAttachmentRecord {
  id: string;
  originalFilename: string;
  sanitizedFilename: string;
  mimeType: string;
  extension: string;
  fileSizeBytes: number;
  isPrivateFinancialEvidence?: boolean;
  createdAt?: string;
}

export interface SupportMessageRecord {
  id: string;
  conversationId: string;
  clientMessageId?: string | null;
  senderType: "CUSTOMER" | "VENDOR" | "SUPPORT_STAFF" | "SUPER_ADMIN" | "SYSTEM";
  senderId: string;
  senderName: string;
  body: string;
  messageType: "TEXT" | "ATTACHMENT" | "SYSTEM_EVENT" | "INTERNAL_NOTE";
  isInternal: boolean;
  replyToMessageId?: string | null;
  deliveryStatus: "SENT" | "DELIVERED" | "READ";
  deliveredAt?: string | null;
  readAt?: string | null;
  createdAt: string;
  attachments?: SupportAttachmentRecord[];
}

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string;
  requesterRole: SupportRequesterRole;
  clientId?: string | null;
  vendorId?: string | null;
  relatedVendorId?: string | null;
  relatedOrderId?: string | null;
  relatedTopUpId?: string | null;
  relatedWithdrawalId?: string | null;
  relatedClientWithdrawalId?: string | null;
  category: string;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  title: string;
  description: string;
  isFinancialDispute: boolean;
  isOverdue: boolean;
  escalationLevel: number;
  reopenedCount: number;
  firstResponseDueAt?: string | null;
  resolutionDueAt?: string | null;
  firstRespondedAt?: string | null;
  resolvedAt?: string | null;
  closedAt?: string | null;
  resolutionNotes?: string | null;
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string;
  client?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobile?: string | null;
    status?: string;
    balance?: number;
  } | null;
  vendor?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobileNumber?: string | null;
    verificationStatus?: string;
    currentTierDisplayName?: string | null;
  } | null;
  assignedStaff?: {
    id: string;
    staffCode: string;
    name: string;
    email?: string;
    availabilityStatus?: SupportPresenceStatus;
  } | null;
  department?: { id: string; code: string; name: string } | null;
  conversation?: {
    id: string;
    conversationCode: string;
    status: string;
    unreadBySupport: number;
    unreadByUser: number;
  } | null;
  attachments?: SupportAttachmentRecord[];
  internalNotes?: Array<{
    id: string;
    authorName: string;
    authorRole: string;
    content: string;
    createdAt: string;
  }>;
  history?: Array<{
    id: string;
    actorRole: string;
    actorName?: string | null;
    action: string;
    note?: string | null;
    createdAt: string;
  }>;
  escalations?: Array<{
    id: string;
    level: number;
    reason: string;
    createdAt: string;
    fromStaff?: { name: string; staffCode: string } | null;
    toStaff?: { name: string; staffCode: string } | null;
  }>;
  rating?: {
    rating: number;
    feedback?: string | null;
    createdAt: string;
  } | null;
  _count?: {
    attachments?: number;
    internalNotes?: number;
  };
}

export interface SupportConversationRecord {
  id: string;
  conversationCode: string;
  ticketId?: string | null;
  participantRole: SupportRequesterRole;
  clientId?: string | null;
  vendorId?: string | null;
  assignedStaffId?: string | null;
  status: "OPEN" | "ASSIGNED" | "CLOSED";
  subject?: string | null;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
  unreadBySupport: number;
  unreadByUser: number;
  createdAt: string;
  updatedAt: string;
  client?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobile?: string | null;
    status?: string;
    balance?: number;
    businessType?: string | null;
  } | null;
  vendor?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobileNumber?: string | null;
    verificationStatus?: string;
    currentTierDisplayName?: string | null;
    effectiveCommissionRate?: number;
  } | null;
  assignedStaff?: {
    id: string;
    staffCode: string;
    name: string;
    availabilityStatus: SupportPresenceStatus;
  } | null;
  ticket?: {
    id: string;
    ticketNumber: string;
    title: string;
    category: string;
    status: SupportTicketStatus;
    priority: SupportTicketPriority;
    isFinancialDispute: boolean;
  } | null;
}

export interface FinancialRequestRecord {
  id: string;
  entityType:
    | "TOP_UP"
    | "PAYMENT_CONFIRMATION"
    | "VENDOR_WITHDRAWAL"
    | "CLIENT_WITHDRAWAL"
    | "CLIENT_TRANSACTION";
  entityId: string;
  referenceCode: string;
  vendorId?: string | null;
  clientId?: string | null;
  financialStatus: FinancialTimelineStatus;
  requestedAmount?: number | null;
  approvedAmount?: number | null;
  executedAmount?: number | null;
  transactionReference?: string | null;
  reviewedByActorId?: string | null;
  reviewedByRole?: string | null;
  reviewedAt?: string | null;
  executedByActorId?: string | null;
  executedByRole?: string | null;
  executedAt?: string | null;
  vendorConfirmedAt?: string | null;
  vendorDisputeReason?: string | null;
  reconciledByAdminName?: string | null;
  reconciledAt?: string | null;
  reconciliationNotes?: string | null;
  createdAt: string;
  updatedAt: string;
  vendor?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobileNumber?: string | null;
  } | null;
  client?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobile?: string | null;
  } | null;
}

export interface FinancialAuditLogRecord {
  id: string;
  entityType: string;
  entityId: string;
  referenceCode: string;
  vendorId?: string | null;
  clientId?: string | null;
  eventType: string;
  financialStatus: FinancialTimelineStatus;
  requestedAmount?: number | null;
  approvedAmount?: number | null;
  executedAmount?: number | null;
  paymentMethod?: string | null;
  transactionReference?: string | null;
  proofUrl?: string | null;
  reason?: string | null;
  actorId: string;
  actorRole: string;
  actorName?: string | null;
  previousState?: unknown;
  newState?: unknown;
  createdAt: string;
}

export interface VendorActivityLogRecord {
  id: string;
  vendorId: string;
  actorId: string;
  actorRole: string;
  actorName?: string | null;
  eventType: string;
  summary: string;
  entityType: string;
  entityId: string;
  previousValue?: unknown;
  newValue?: unknown;
  attachmentUrl?: string | null;
  createdAt: string;
}

export interface SupportNotificationRecord {
  id: string;
  recipientRole: string;
  category: string;
  eventType: string;
  title: string;
  message: string;
  ticketId?: string | null;
  conversationId?: string | null;
  financialEntityType?: string | null;
  financialEntityId?: string | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface SupportDashboardSummary {
  stats: {
    openTickets: number;
    inProgressTickets: number;
    escalatedTickets: number;
    overdueTickets: number;
    financialDisputes: number;
    resolvedToday: number;
    unreadChats: number;
    myAssignedCount: number;
  };
  recentTickets: SupportTicketRecord[];
  activeConversations: SupportConversationRecord[];
  unreadNotifications: SupportNotificationRecord[];
}

export interface SupportSLAItem {
  id: string;
  priority: SupportTicketPriority;
  firstResponseMinutes: number;
  resolutionMinutes: number;
  escalationAfterMinutes: number;
  isActive: boolean;
}

export interface SupportSettingsRecord {
  id: string;
  autoAssignEnabled: boolean;
  autoAssignStrategy: "LEAST_LOADED" | "ROUND_ROBIN" | "CATEGORY_MATCH";
  requireMfaForStaff: boolean;
  maxAttachmentBytes: number;
  allowStaffReopenTickets: boolean;
  escalationNotifySuperAdmin: boolean;
}

export interface SupportAnalyticsResponse {
  range: { from: string; to: string; preset: string };
  summary: {
    totalComplaints: number;
    unresolvedComplaints: number;
    reopenedComplaints: number;
    escalationRatePercent: number;
    avgFirstResponseMinutes: number;
    avgResolutionMinutes: number;
    financialDisputeResolutionMinutes: number;
    paymentConfirmationDelayMinutes: number;
    customerSatisfaction: number;
    vendorSatisfaction: number;
  };
  complaintsByCategory: Array<{ category: string; count: number }>;
  complaintsByRequester: Record<string, number>;
  staffPerformance: Array<{
    staffId: string;
    staffCode: string;
    name: string;
    department: string;
    assigned: number;
    resolved: number;
    openWorkload: number;
    avgFirstResponseMinutes: number;
  }>;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface SuperAdminUser {
  id: string;
  name: string;
  email: string;
  supabaseUserId?: string | null;
  role: "super_admin" | "admin" | "staff";
  isActive: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  vendors: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    active: number;
  };
  vendorWallets: {
    totalBalance: number;
    totalLocked: number;
    totalTopUpVolume: number;
    totalCommissionEarned: number;
    totalWithdrawn: number;
  };
  clients: {
    total: number;
    active: number;
    blocked: number;
    totalBalance: number;
  };
  topUps: {
    total: number;
    pendingAdminResponse: number;
    awaitingPayment: number;
    completed: number;
  };
  confirmations: {
    pendingVerification: number;
    approved: number;
    approvedVolume: number;
  };
  transactions: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    requestedVolume: number;
    approvedVolume: number;
    commissionDistributed: number;
  };
  withdrawals: {
    vendorPending: number;
    vendorApprovedVolume: number;
    clientPending: number;
    clientApprovedVolume: number;
  };
  profits: {
    realizedProfit: number;
    pendingProfit: number;
    totalProfit: number;
  };
  platform: {
    activeTiers: number;
    activeFcfsQueueSize: number;
  };
  timeline: Array<{
    date: string;
    orderVolume: number;
    topUpVolume: number;
    commission: number;
  }>;
  recentOrders: ClientTransactionRecord[];
  recentVendors: VendorRecord[];
  recentTopUps: TopUpRequestRecord[];
  recentAuditLogs: AuditLogRecord[];
}

export interface VendorBankAccount {
  id: string;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
  accountHolderName: string;
  branchName?: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface VendorWalletAccount {
  id: string;
  walletName: string;
  walletId: string;
  qrCode?: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface VendorDocumentRecord {
  id: string;
  documentType: string;
  title: string;
  fileUrl: string;
  status: "pending" | "approved" | "rejected";
  notes?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  createdAt: string;
}

export interface VendorRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber?: string;
  countryName?: string | null;
  countryIso?: string | null;
  whatsappNumber?: string | null;
  telegramId?: string | null;
  profilePhoto?: string | null;
  document?: string | null;
  verificationStatus: "pending" | "approved" | "rejected";
  rejectionReason?: string | null;
  isActive: boolean;
  isEmailVerified?: boolean;
  currentTier?: string;
  currentTierName?: string;
  currentTierDisplayName?: string;
  commissionMode?: "AUTO" | "MANUAL";
  manualCommissionRate?: number | null;
  manualCommissionReason?: string | null;
  effectiveCommissionRate?: number;
  silverVAchievementCount?: number;
  requiredSilverVAchievements?: number;
  isWithdrawalEligible?: boolean;
  withdrawalUnlockedAt?: string | null;
  tierAchievements?: Array<{
    id: string;
    tierName: string;
    year: number;
    month: number;
    monthLabel?: string | null;
    achievedTierName: string;
    totalMonthlyTopUp: number;
    achievedAt: string;
    source: string;
  }>;
  financialWallet?: {
    balance: number;
    lockedBalance: number;
    totalDeposited: number;
    totalWithdrawn: number;
    totalCommissionEarned: number;
    commissionBalance: number;
    totalClientTransacted: number;
  } | null;
  bankAccounts?: VendorBankAccount[];
  wallets?: VendorWalletAccount[];
  documents?: VendorDocumentRecord[];
  createdAt: string;
  updatedAt?: string;
}

export interface ClientStats {
  totalClients: number;
  activeClients: number;
  inactiveClients: number;
  blockedClients: number;
  verifiedClients: number;
  unverifiedClients: number;
}

export interface ClientRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
  whatsappNumber?: string | null;
  alternativeMobileNumber?: string | null;
  platformUrl?: string | null;
  businessType?: string | null;
  telegramIds?: string[];
  status: "active" | "inactive" | "blocked";
  isActive: boolean;
  isBlocked: boolean;
  isVerified: boolean;
  balance: number;
  lastLoginAt?: string | null;
  createdAt: string;
  _count?: {
    transactions: number;
    withdrawals: number;
    bankAccounts: number;
    wallets: number;
  };
  bankAccounts?: Array<{
    id: string;
    bankName: string;
    accountNumber: string;
    ifscCode: string;
    accountHolderName: string;
    branchName?: string | null;
    isDefault: boolean;
    isActive: boolean;
  }>;
  wallets?: Array<{
    id: string;
    walletName: string;
    walletId: string;
    qrCode?: string | null;
    isDefault: boolean;
    isActive: boolean;
  }>;
}

export interface ClientTransactionRecord {
  id: string;
  transactionId: string;
  clientId: string;
  vendorId?: string | null;
  requestedAmount: number;
  allocatedAmount: number;
  submittedAmount: number;
  approvedAmount: number;
  paymentMethod: string;
  status: string;
  allocationStatus: string;
  externalTransactionId?: string | null;
  tierAtTransaction?: string | null;
  commissionPercentage: number;
  commissionAmount: number;
  priorityPosition?: number | null;
  clientReference?: string | null;
  rejectionReason?: string | null;
  paymentDetails?: Record<string, unknown> | null;
  createdAt: string;
  submittedAt?: string | null;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  client?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobile?: string;
    businessType?: string | null;
  } | null;
  vendor?: {
    id?: string | null;
    name?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    mobileNumber?: string;
    mobile?: string;
    currentTierDisplayName?: string;
    effectiveCommissionRate?: number;
  } | null;
}

export interface FcfsQueueRecord {
  id: string;
  vendorId: string;
  priorityPosition: number;
  isActive: boolean;
  lastAllocatedAt?: string | null;
  consecutiveSkips: number;
  totalAllocatedTransactions: number;
  totalAllocatedVolume: number;
  vendor?: VendorRecord;
}

export interface VendorTierRecord {
  id: string;
  name: string;
  divisionGroup: string;
  level?: string | null;
  displayName: string;
  minTopUp: number;
  maxTopUp: number;
  commissionRate: number;
  orderPriority: number;
  icon?: string | null;
  description?: string | null;
  isActive: boolean;
  activeVendorsCount?: number;
  vendorCount?: number;
}

export interface TopUpRequestRecord {
  id: string;
  topUpId: string;
  vendorId: string;
  requestedAmount: number;
  preferredPaymentMethod: string;
  countryName?: string | null;
  countryIso?: string | null;
  countryCode?: string | null;
  vendorBankDetails?: Array<Record<string, unknown>>;
  vendorWalletDetails?: Array<Record<string, unknown>>;
  requestedDestinationIds?: string[];
  requestedDestinationsSnapshot?: Array<Record<string, unknown>>;
  notes?: string | null;
  status: string;
  adminResponse?: Record<string, unknown> | null;
  createdAt: string;
  vendor?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobileNumber?: string;
    countryName?: string | null;
    countryIso?: string | null;
    countryCode?: string | null;
    currentTierDisplayName?: string;
    bankAccounts?: VendorBankAccount[];
    wallets?: VendorWalletAccount[];
  } | null;
}

export interface PaymentConfirmationRecord {
  id: string;
  confirmationId: string;
  topUpRequestId: string;
  vendorId: string;
  amountPaid: number;
  paymentMethod: "bank" | "wallet";
  transactionId: string;
  transactionDate: string;
  paymentProof: string;
  note?: string | null;
  status: "PAYMENT_SUBMITTED" | "APPROVED" | "REJECTED";
  rejectionReason?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  vendor?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
  topUpRequest?: {
    id: string;
    topUpId: string;
    requestedAmount: number;
    status: string;
  } | null;
  destination?: PaymentDestinationRecord | null;
}

export interface PaymentDestinationRecord {
  id: string;
  type: "bank" | "wallet";
  name: string;
  bankName?: string | null;
  accountNumber?: string | null;
  branchName?: string | null;
  ifscCode?: string | null;
  accountHolderName?: string | null;
  walletName?: string | null;
  walletId?: string | null;
  qrCode?: string | null;
  minAmount: number;
  maxAmount: number;
  dailyLimit: number;
  todayCollected: number;
  countryName?: string | null;
  countryIso?: string | null;
  countryCode?: string | null;
  sourceTag?: string;
  isActive: boolean;
  instructions?: string | null;
}

export interface VendorWithdrawalRecord {
  id: string;
  withdrawalId: string;
  vendorId: string;
  amount: number;
  destinationType: "bank" | "wallet";
  destinationDetails: Record<string, unknown>;
  notes?: string | null;
  status: "PENDING_ADMIN_PAYMENT" | "PAYMENT_SENT_BY_ADMIN" | "APPROVED" | "REJECTED";
  adminPaymentDetails?: Record<string, unknown> | null;
  vendorConfirmation?: Record<string, unknown> | null;
  createdAt: string;
  vendorAvailableBalance?: number;
  vendorCommissionBalance?: number;
  vendorSilverVAchievementCount?: number;
  vendorIsWithdrawalEligible?: boolean;
  vendor?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobileNumber?: string;
    verificationStatus?: "pending" | "approved" | "rejected";
    isActive?: boolean;
    currentTierDisplayName?: string;
    silverVAchievementCount?: number;
    isWithdrawalEligible?: boolean;
    withdrawalUnlockedAt?: string | null;
    bankAccounts?: VendorBankAccount[];
    financialWallet?: {
      commissionBalance: number;
      totalWithdrawn: number;
      balance: number;
    } | null;
  } | null;
}

export interface ClientWithdrawalRecord {
  id: string;
  withdrawalId: string;
  clientId: string;
  amount: number;
  destinationType: "bank" | "wallet";
  destinationDetails: Record<string, unknown>;
  notes?: string | null;
  status: "PENDING_ADMIN_PAYMENT" | "PAYMENT_SENT_BY_ADMIN" | "APPROVED" | "REJECTED";
  adminPaymentDetails?: Record<string, unknown> | null;
  clientConfirmation?: Record<string, unknown> | null;
  financialSettlement?: Record<string, unknown> | null;
  createdAt: string;
  client?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobile?: string;
    balance?: number;
    businessType?: string | null;
  } | null;
  paidByAdmin?: { id: string; name: string; email: string } | null;
}

export interface ProfitAnalyticsResponse {
  summary: {
    totalRealizedProfit: number;
    totalPendingProfit: number;
    totalCombinedProfit: number;
    totalSettledVolume: number;
    totalVendorCommissionDeducted: number;
    totalCombinedCommission: number;
    totalNetPaidToClients: number;
    avgProfitMargin: number;
    totalSettledCount: number;
    totalPendingCount: number;
    totalProfitableClientsCount: number;
  };
  clientBreakdown: Array<{
    clientId: string;
    clientName: string;
    clientEmail: string;
    clientPhone: string;
    totalRealizedProfit: number;
    totalPendingProfit: number;
    totalProfit: number;
    totalVolume: number;
    totalVendorCommission: number;
    totalCombinedCommission: number;
    totalNetPaid: number;
    settledCount: number;
    pendingCount: number;
    totalCount: number;
    avgProfitMargin: number;
    lastSettlementDate: string | null;
  }>;
  profitLedger: Array<{
    id: string;
    withdrawalId: string;
    client?: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      mobile?: string;
    } | null;
    amount: number;
    adminCommissionPercentage: number;
    adminProfitAmount: number;
    vendorCommissionDeducted: number;
    totalCombinedCommission: number;
    netPaidAmount: number;
    destinationType: string;
    transactionId: string;
    paymentProof?: string | null;
    status: string;
    createdAt: string;
    settledAt?: string | null;
  }>;
  pagination: {
    page: number;
    limit: number;
    totalPages: number;
    totalRecords: number;
  };
}

export interface AuditLogRecord {
  id: string;
  actor: string;
  actorRole: string;
  actorName?: string;
  actorEmail?: string;
  action: string;
  targetType: string;
  targetId: string;
  status?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  timestamp: string;
  createdAt: string;
}

export type BroadcastType =
  | "GENERAL_ANNOUNCEMENT"
  | "MAINTENANCE_ALERT"
  | "IMPORTANT_UPDATE"
  | "PROMOTIONAL_NOTIFICATION"
  | "WALLET_INFORMATION"
  | "ACCOUNT_UPDATE"
  | "SYSTEM_NOTIFICATION";

export type BroadcastAudienceType =
  | "ALL_USERS"
  | "ALL_VENDORS"
  | "ALL_CLIENTS"
  | "SPECIFIC_VENDOR"
  | "SPECIFIC_CLIENT"
  | "MULTIPLE_USERS"
  | "FILTERED_USERS";

export type BroadcastStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "PROCESSING"
  | "SENT"
  | "PARTIALLY_FAILED"
  | "FAILED"
  | "CANCELLED";

export interface BroadcastNotificationRecord {
  id: string;
  title: string;
  message: string;
  imageUrl?: string | null;
  broadcastType: BroadcastType;
  category: string;
  audienceType: BroadcastAudienceType;
  targetUserIds: string[];
  targetRoles: string[];
  audienceFilters?: Record<string, unknown> | null;
  priority: "low" | "default" | "high" | "critical" | string;
  deepLinkScreen?: string | null;
  scheduledAt?: string | null;
  sentAt?: string | null;
  cancelledAt?: string | null;
  status: BroadcastStatus;
  totalRecipients: number;
  successfulDeliveries: number;
  failedDeliveries: number;
  readCount: number;
  createdByAdmin?: {
    id: string;
    name: string;
    email: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDeliveryLogRecord {
  id: string;
  broadcastId?: string | null;
  notificationId?: string | null;
  ownerRole: "vendor" | "client" | "admin";
  userId: string;
  expoPushToken?: string | null;
  platform?: "ios" | "android" | "web" | null;
  ticketId?: string | null;
  status: "pending" | "sent_ticket" | "ok" | "failed" | "no_token";
  errorCode?: string | null;
  errorMessage?: string | null;
  retryCount: number;
  lastAttemptAt: string;
}

export interface BroadcastStatsSummary {
  totalBroadcasts: number;
  scheduledCount: number;
  totalRecipientsReached: number;
  successfulDeliveries: number;
  failedDeliveries: number;
  totalReadCount: number;
}

export interface BroadcastVendorRecipientOption {
  id: string;
  ownerRole: "vendor";
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  verificationStatus: string;
  isActive: boolean;
  currentTierDisplayName?: string | null;
  isWithdrawalEligible?: boolean;
}

export interface BroadcastClientRecipientOption {
  id: string;
  ownerRole: "client";
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  status: string;
  isActive: boolean;
  isBlocked: boolean;
  businessType?: string | null;
}

export interface BroadcastDetailPayload {
  broadcast: BroadcastNotificationRecord;
  readStats: {
    readCount: number;
    unreadCount: number;
    totalInAppCreated: number;
  };
  deliveryBreakdown: Record<string, number>;
  deliveryLogs: NotificationDeliveryLogRecord[];
}

import { getApiBaseUrl } from "@/config/api";
import {
  parseApiResponse,
  sendMultipartRequest,
  wrapNetworkCall,
  type ProfilePhotoAsset,
  type VendorProfile,
} from "@/services/vendorAuthApi";
import { appendProfilePhotoToFormData } from "@/utils/imagePickerHelper";

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore?: boolean;
}

export interface VendorBankAccount {
  id: string;
  vendorId: string;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
  accountHolderName: string;
  branchName: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VendorPaymentWallet {
  id: string;
  vendorId: string;
  walletName: string;
  walletId: string;
  qrCode: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VendorDocumentItem {
  id: string;
  vendorId: string;
  documentType: string;
  title: string;
  fileUrl: string;
  publicId: string | null;
  status: "pending" | "approved" | "rejected";
  notes: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExtendedVendorProfile extends VendorProfile {
  currentTierName?: string;
  currentTierDisplayName?: string;
  manualCommissionRate?: number | null;
  manualCommissionReason?: string | null;
  totalMonthlyTopUp?: number;
  bankAccounts?: VendorBankAccount[];
  wallets?: VendorPaymentWallet[];
  documents?: VendorDocumentItem[];
}

export interface VendorWalletSummary {
  walletId: string;
  vendorId: string;
  balance: number;
  lockedBalance: number;
  availableBalance: number;
  totalDeposited: number;
  totalWithdrawn: number;
  totalCommissionEarned: number;
  commissionBalance: number;
  totalClientTransacted: number;
  currency: string;
  isActive: boolean;
}

export interface VendorOverviewStats {
  totalTopUp: number;
  totalDeposit: number;
  totalWithdraw: number;
  totalCommission: number;
  commissionBalance: number;
  totalCommissionEarned: number;
  walletBalance: number;
  availableBalance: number;
  timeframe: string;
}

export interface WalletLedgerTransaction {
  id: string;
  transactionNumber: string;
  vendorId: string;
  walletId: string;
  transactionType:
    | "CREDIT_TOPUP"
    | "DEBIT_CLIENT_TRANSACTION"
    | "COMMISSION_CREDIT"
    | "WITHDRAWAL"
    | "ADJUSTMENT";
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  description: string | null;
  createdBy: string;
  createdAt: string;
}

export type CommissionTimeframe =
  | "all"
  | "today"
  | "week"
  | "month"
  | "last_month"
  | "year";

export type CommissionFilterType = "all" | "earned" | "withdrawn";

export interface CommissionTransactionItem extends WalletLedgerTransaction {
  kind: "earned" | "withdrawn";
  clientName: string | null;
  orderAmount: number | null;
  commissionPercentage: number | null;
  tierName: string | null;
  externalUtr: string | null;
  withdrawalDestination: string | null;
  withdrawalStatus: string | null;
}

export interface CommissionTransactionsSummary {
  periodEarned: number;
  periodWithdrawn: number;
  periodNet: number;
  commissionBalance: number;
  totalCommissionEarned: number;
  totalWithdrawn: number;
}

export interface CommissionTransactionQuery {
  page?: number;
  limit?: number;
  type?: CommissionFilterType;
  timeframe?: CommissionTimeframe;
  month?: number | null;
  year?: number | null;
}

export interface CompanyPaymentDestination {
  id: string;
  type: "bank" | "wallet";
  destinationType?: "bank" | "wallet";
  name: string;
  bankName: string | null;
  accountNumber: string | null;
  branchName: string | null;
  ifscCode: string | null;
  accountHolderName: string | null;
  walletName: string | null;
  walletId: string | null;
  qrCode: string | null;
  minAmount: number;
  maxAmount: number;
  instructions: string | null;
  countryName: string | null;
  countryIso: string | null;
  countryCode: string | null;
  isActive: boolean;
}

export interface DestinationAllocationItem {
  destinationId: string;
  destinationName?: string;
  name?: string;
  type?: "bank" | "wallet";
  amount?: number;
  assignedAmount?: number;
  instructions?: string | null;
  destination?: Partial<CompanyPaymentDestination>;
}

export interface PaymentConfirmationItem {
  id: string;
  confirmationId: string;
  topUpRequestId: string;
  amountPaid: number;
  paymentDestinationId: string;
  paymentMethod: "bank" | "wallet";
  transactionId: string;
  transactionDate: string;
  paymentProof: string;
  note: string | null;
  status: "PAYMENT_SUBMITTED" | "APPROVED" | "REJECTED";
  rejectionReason: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  destination?: CompanyPaymentDestination;
}

export interface TopUpRequestItem {
  id: string;
  topUpId: string;
  vendorId: string;
  requestedAmount: number;
  preferredPaymentMethod: "bank" | "wallet" | "both";
  requestedDestinationIds: string[];
  notes: string | null;
  status:
    | "PENDING_ADMIN_RESPONSE"
    | "AWAITING_PAYMENT"
    | "PAYMENT_SUBMITTED"
    | "COMPLETED"
    | "APPROVED"
    | "REJECTED"
    | "CANCELLED";
  adminResponse?: {
    approvedAmount?: number;
    selectedDestinations?: string[];
    assignedDestinations?: CompanyPaymentDestination[];
    destinationAllocations?: DestinationAllocationItem[];
    adminMessage?: string;
    respondedAt?: string;
  } | null;
  confirmations?: PaymentConfirmationItem[];
  createdAt: string;
  updatedAt: string;
}

export interface VendorTierItem {
  id: string;
  name: string;
  divisionGroup: string;
  level: string | null;
  displayName: string;
  minTopUp: number;
  maxTopUp: number;
  commissionRate: number;
  orderPriority: number;
  icon: string | null;
  description: string | null;
  isActive: boolean;
}

export interface VendorTierProgress {
  vendorId: string;
  year: number;
  month: number;
  monthLabel: string;
  totalMonthlyTopUp: number;
  currentTierName: string;
  nextTierName: string | null;
  amountToNextTier: number;
  progressPercentage: number;
  isMaxTier: boolean;
  commissionMode: "AUTO" | "MANUAL";
  effectiveCommissionRate: number;
  manualCommissionRate: number | null;
  manualCommissionReason: string | null;
  silverVAchievementCount?: number;
  requiredSilverVAchievements?: number;
  isWithdrawalEligible?: boolean;
  withdrawalUnlockedAt?: string | null;
  withdrawalEligibility?: VendorWithdrawalEligibilityReport;
  lastUpdatedAt: string;
}

export interface VendorSilverVAchievementItem {
  id: string;
  tierName: string;
  year: number;
  month: number;
  monthLabel: string | null;
  achievedTierName: string;
  totalMonthlyTopUp: number;
  achievedAt: string;
  source: string;
  isVerified: boolean;
}

export interface VendorWithdrawalEligibilityReport {
  silverVAchievementCount: number;
  requiredAchievements: number;
  remainingAchievements: number;
  isWithdrawalEligible: boolean;
  withdrawalUnlockedAt: string | null;
  eligibilityStatusLabel: "UNLOCKED" | "IN_PROGRESS" | "LOCKED";
  statusMessage: string;
  minWithdrawalAmount: number;
  commissionBalance: number;
  pendingReservedAmount: number;
  availableWalletBalance: number;
  eligibleWithdrawalAmount: number;
  isAccountActive: boolean;
  isVendorVerified: boolean;
  hasVerifiedBankAccount: boolean;
  canSubmitWithdrawal: boolean;
  defaultBankAccount: VendorBankAccount | null;
  verifiedBankAccounts: VendorBankAccount[];
  achievements: VendorSilverVAchievementItem[];
}

export interface VendorMonthlyHistoryItem {
  id: string;
  year: number;
  month: number;
  monthLabel: string | null;
  totalTopUp: number;
  currentTierDisplayName: string;
  effectiveCommissionRate: number;
  commissionMode: "AUTO" | "MANUAL";
  isClosed: boolean;
}

export interface TierMovementItem {
  id: string;
  previousTierName: string;
  newTierName: string;
  topUpAmountAtChange: number;
  totalMonthlyTopUp: number;
  previousCommission: number;
  newCommission: number;
  reason: string;
  changedAt: string;
}

export interface FcfsQueueStatus {
  priorityPosition: number;
  aheadInQueue: number;
  totalVendorsInQueue: number;
  isQueueActive: boolean;
  lastAllocatedAt: string | null;
  consecutiveSkips: number;
  totalAllocatedTransactions: number;
  totalAllocatedVolume: number;
  availableBalance: number;
}

export interface ClientPaymentRequestItem {
  id: string;
  transactionId: string;
  clientId: string;
  vendorId: string | null;
  requestedAmount: number;
  allocatedAmount: number;
  submittedAmount: number;
  approvedAmount: number;
  paymentMethod: "bank" | "wallet" | "both";
  status: string;
  allocationStatus: string;
  externalTransactionId: string | null;
  commissionPercentage: number;
  commissionAmount: number;
  tierAtTransaction: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  client?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    mobile: string;
  } | null;
}

export interface VendorWithdrawalItem {
  id: string;
  withdrawalId: string;
  vendorId: string;
  amount: number;
  destinationType: "bank" | "wallet";
  isManualDestination: boolean;
  selectedAccountId: string | null;
  destinationDetails: Record<string, unknown>;
  notes: string | null;
  status:
    | "PENDING_ADMIN_PAYMENT"
    | "PAYMENT_SENT_BY_ADMIN"
    | "APPROVED"
    | "REJECTED";
  adminPaymentDetails?: {
    paidAmount?: number;
    transactionId?: string;
    paymentProof?: string | null;
    adminNotes?: string;
    paidAt?: string;
  } | null;
  vendorConfirmation?: {
    isApproved?: boolean;
    confirmedAt?: string;
    rejectionReason?: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}

const authedJsonRequest = async <T>(
  token: string,
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
  } = {}
): Promise<T> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
      },
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
    });
    return parseApiResponse<T>(res);
  });
};

// =============================================================================
// PROFILE & DOCUMENTS
// =============================================================================

export const getVendorFullProfileApi = (token: string) =>
  authedJsonRequest<{ vendor: ExtendedVendorProfile }>(
    token,
    "/vendors/profile"
  ).then((d) => d.vendor);

export const updateVendorProfileApi = async (
  token: string,
  payload: {
    firstName?: string;
    lastName?: string;
    mobileNumber?: string;
    countryCode?: string;
    countryIso?: string;
    whatsappNumber?: string;
    whatsappCountryCode?: string;
    whatsappCountryIso?: string;
    telegramId?: string;
  },
  photo?: ProfilePhotoAsset | null
): Promise<ExtendedVendorProfile> => {
  if (!photo?.uri) {
    const data = await authedJsonRequest<{ vendor: ExtendedVendorProfile }>(
      token,
      "/vendors/profile",
      { method: "PUT", body: payload }
    );
    return data.vendor;
  }

  return wrapNetworkCall(async () => {
    const formData = new FormData();
    Object.entries(payload).forEach(([k, v]) => {
      if (v !== undefined && v !== null) {
        formData.append(k, String(v));
      }
    });
    await appendProfilePhotoToFormData(formData, "profilePhoto", photo);
    const data = await sendMultipartRequest<{ vendor: ExtendedVendorProfile }>({
      endpoint: `${getApiBaseUrl()}/vendors/profile`,
      method: "PUT",
      token,
      formData,
    });
    return data.vendor;
  });
};

export const getVendorDocumentsApi = (token: string) =>
  authedJsonRequest<{ documents: VendorDocumentItem[] }>(
    token,
    "/vendors/documents"
  ).then((d) => d.documents);

export const uploadVendorDocumentApi = async (
  token: string,
  payload: { documentType: string; title: string; notes?: string },
  asset: ProfilePhotoAsset
): Promise<VendorDocumentItem> => {
  return wrapNetworkCall(async () => {
    const formData = new FormData();
    formData.append("documentType", payload.documentType);
    formData.append("title", payload.title);
    if (payload.notes?.trim()) {
      formData.append("notes", payload.notes.trim());
    }
    await appendProfilePhotoToFormData(formData, "document", asset);

    const data = await sendMultipartRequest<{ document: VendorDocumentItem }>({
      endpoint: `${getApiBaseUrl()}/vendors/documents`,
      method: "POST",
      token,
      formData,
    });
    return data.document;
  });
};

export const deleteVendorDocumentApi = (token: string, documentId: string) =>
  authedJsonRequest<{ deletedId: string }>(
    token,
    `/vendors/documents/${documentId}`,
    { method: "DELETE" }
  );

// =============================================================================
// BANK ACCOUNTS CRUD
// =============================================================================

export const getBankAccountsApi = (token: string) =>
  authedJsonRequest<{ bankAccounts: VendorBankAccount[] }>(
    token,
    "/vendors/bank-accounts"
  ).then((d) => d.bankAccounts);

export const addBankAccountApi = (
  token: string,
  payload: {
    accountNumber: string;
    ifscCode: string;
    bankName: string;
    accountHolderName: string;
    branchName: string;
    isDefault?: boolean;
  }
) =>
  authedJsonRequest<{
    bankAccount: VendorBankAccount;
    bankAccounts: VendorBankAccount[];
  }>(token, "/vendors/bank-accounts", { method: "POST", body: payload });

export const updateBankAccountApi = (
  token: string,
  bankAccountId: string,
  payload: Partial<{
    accountNumber: string;
    ifscCode: string;
    bankName: string;
    accountHolderName: string;
    branchName: string;
    isDefault: boolean;
  }>
) =>
  authedJsonRequest<{
    bankAccount: VendorBankAccount;
    bankAccounts: VendorBankAccount[];
  }>(token, `/vendors/bank-accounts/${bankAccountId}`, {
    method: "PUT",
    body: payload,
  });

export const setDefaultBankAccountApi = (
  token: string,
  bankAccountId: string
) =>
  authedJsonRequest<{
    bankAccount: VendorBankAccount;
    bankAccounts: VendorBankAccount[];
  }>(token, `/vendors/bank-accounts/${bankAccountId}/default`, {
    method: "PATCH",
  });

export const deleteBankAccountApi = (token: string, bankAccountId: string) =>
  authedJsonRequest<{ bankAccounts: VendorBankAccount[] }>(
    token,
    `/vendors/bank-accounts/${bankAccountId}`,
    { method: "DELETE" }
  );

// =============================================================================
// WALLETS / UPI CRUD
// =============================================================================

export const getWalletsApi = (token: string) =>
  authedJsonRequest<{ wallets: VendorPaymentWallet[] }>(
    token,
    "/vendors/wallets"
  ).then((d) => d.wallets);

export const addWalletApi = async (
  token: string,
  payload: { walletName: string; walletId: string; isDefault?: boolean },
  qrAsset?: ProfilePhotoAsset | null
) => {
  if (!qrAsset?.uri) {
    return authedJsonRequest<{
      wallet: VendorPaymentWallet;
      wallets: VendorPaymentWallet[];
    }>(token, "/vendors/wallets", { method: "POST", body: payload });
  }

  return wrapNetworkCall(async () => {
    const formData = new FormData();
    formData.append("walletName", payload.walletName);
    formData.append("walletId", payload.walletId);
    if (payload.isDefault !== undefined) {
      formData.append("isDefault", String(payload.isDefault));
    }
    await appendProfilePhotoToFormData(formData, "qrCode", qrAsset);

    return sendMultipartRequest<{
      wallet: VendorPaymentWallet;
      wallets: VendorPaymentWallet[];
    }>({
      endpoint: `${getApiBaseUrl()}/vendors/wallets`,
      method: "POST",
      token,
      formData,
    });
  });
};

export const updateWalletApi = async (
  token: string,
  walletSubId: string,
  payload: Partial<{ walletName: string; walletId: string; isDefault: boolean }>,
  qrAsset?: ProfilePhotoAsset | null
) => {
  if (!qrAsset?.uri) {
    return authedJsonRequest<{
      wallet: VendorPaymentWallet;
      wallets: VendorPaymentWallet[];
    }>(token, `/vendors/wallets/${walletSubId}`, {
      method: "PUT",
      body: payload,
    });
  }

  return wrapNetworkCall(async () => {
    const formData = new FormData();
    if (payload.walletName !== undefined) {
      formData.append("walletName", payload.walletName);
    }
    if (payload.walletId !== undefined) {
      formData.append("walletId", payload.walletId);
    }
    if (payload.isDefault !== undefined) {
      formData.append("isDefault", String(payload.isDefault));
    }
    await appendProfilePhotoToFormData(formData, "qrCode", qrAsset);

    return sendMultipartRequest<{
      wallet: VendorPaymentWallet;
      wallets: VendorPaymentWallet[];
    }>({
      endpoint: `${getApiBaseUrl()}/vendors/wallets/${walletSubId}`,
      method: "PUT",
      token,
      formData,
    });
  });
};

export const setDefaultWalletApi = (token: string, walletSubId: string) =>
  authedJsonRequest<{
    wallet: VendorPaymentWallet;
    wallets: VendorPaymentWallet[];
  }>(token, `/vendors/wallets/${walletSubId}/default`, { method: "PATCH" });

export const deleteWalletApi = (token: string, walletSubId: string) =>
  authedJsonRequest<{ wallets: VendorPaymentWallet[] }>(
    token,
    `/vendors/wallets/${walletSubId}`,
    { method: "DELETE" }
  );

// =============================================================================
// WALLET, LEDGER, OVERVIEW STATS, TIERS & FCFS
// =============================================================================

export const getVendorWalletApi = (token: string) =>
  authedJsonRequest<{ wallet: VendorWalletSummary }>(
    token,
    "/vendors/wallet"
  ).then((d) => d.wallet);

export const getVendorOverviewStatsApi = (
  token: string,
  timeframe: "today" | "week" | "month" | "year" | "all" = "month"
) =>
  authedJsonRequest<{ stats: VendorOverviewStats }>(
    token,
    `/vendors/wallet/overview-stats?timeframe=${encodeURIComponent(timeframe)}`
  ).then((d) => d.stats);

export const getVendorWalletTransactionsApi = (
  token: string,
  params: { page?: number; limit?: number; transactionType?: string } = {}
) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.transactionType) {
    qs.set("transactionType", params.transactionType);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return authedJsonRequest<{
    transactions: WalletLedgerTransaction[];
    pagination: PaginationMeta;
  }>(token, `/vendors/wallet/transactions${suffix}`);
};

export const getVendorCommissionTransactionsApi = (
  token: string,
  params: CommissionTransactionQuery = {}
) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.type) qs.set("type", params.type);
  if (params.timeframe) qs.set("timeframe", params.timeframe);
  if (params.month) qs.set("month", String(params.month));
  if (params.year) qs.set("year", String(params.year));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return authedJsonRequest<{
    transactions: CommissionTransactionItem[];
    summary: CommissionTransactionsSummary;
    pagination: PaginationMeta;
  }>(token, `/vendors/commission-transactions${suffix}`);
};

export const getFcfsStatusApi = (token: string) =>
  authedJsonRequest<{ status: FcfsQueueStatus }>(
    token,
    "/vendors/fcfs-status"
  ).then((d) => d.status);

export const getTiersApi = (token: string) =>
  authedJsonRequest<{ tiers: VendorTierItem[] }>(token, "/vendors/tiers").then(
    (d) => d.tiers
  );

export const getTierProgressApi = (token: string) =>
  authedJsonRequest<{ progress: VendorTierProgress }>(
    token,
    "/vendors/tier-progress"
  ).then((d) => d.progress);

export const getMonthlyHistoryApi = (token: string) =>
  authedJsonRequest<{ history: VendorMonthlyHistoryItem[] }>(
    token,
    "/vendors/monthly-history"
  ).then((d) => d.history);

export const getTierMovementsApi = (token: string) =>
  authedJsonRequest<{ movements: TierMovementItem[] }>(
    token,
    "/vendors/tier-movements"
  ).then((d) => d.movements);

// =============================================================================
// COMPANY PAYMENT DESTINATIONS & TOP-UPS
// =============================================================================

export const getPaymentDestinationsApi = (
  token: string,
  params: {
    type?: "bank" | "wallet";
    includeAllCountries?: boolean;
    search?: string;
    page?: number;
    limit?: number;
  } = {}
) => {
  const qs = new URLSearchParams();
  if (params.type) qs.set("type", params.type);
  if (params.includeAllCountries) qs.set("includeAllCountries", "true");
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return authedJsonRequest<{
    destinations: CompanyPaymentDestination[];
    banks: CompanyPaymentDestination[];
    wallets: CompanyPaymentDestination[];
    pagination?: PaginationMeta;
  }>(token, `/vendors/payment-destinations${suffix}`);
};

export const getTopUpsApi = (
  token: string,
  params: { page?: number; limit?: number; status?: string } = {}
) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return authedJsonRequest<{
    topUps: TopUpRequestItem[];
    pagination: PaginationMeta;
  }>(token, `/vendors/topups${suffix}`);
};

export const createTopUpApi = (
  token: string,
  payload: {
    requestedAmount: number;
    preferredPaymentMethod: "bank" | "wallet" | "both";
    requestedDestinationIds?: string[];
    selectedBankAccountIds?: string[];
    selectedWalletIds?: string[];
    notes?: string;
  }
) =>
  authedJsonRequest<{
    topUpRequestId: string;
    topUpId: string;
    requestedAmount: number;
    status: string;
  }>(token, "/vendors/topups", { method: "POST", body: payload });

export const checkTransactionIdApi = (token: string, transactionId: string) =>
  authedJsonRequest<{ isUnique: boolean; message: string }>(
    token,
    `/vendors/topups/check-transaction-id?transactionId=${encodeURIComponent(
      transactionId
    )}`
  );

export const submitPaymentConfirmationApi = async (
  token: string,
  topUpRequestId: string,
  payload: {
    amountPaid: number;
    paymentDestinationId: string;
    paymentMethod: "bank" | "wallet";
    transactionId: string;
    note?: string;
  },
  proofAsset: ProfilePhotoAsset
) => {
  return wrapNetworkCall(async () => {
    const formData = new FormData();
    formData.append("amountPaid", String(payload.amountPaid));
    formData.append("paymentDestinationId", payload.paymentDestinationId);
    formData.append("paymentMethod", payload.paymentMethod);
    formData.append("transactionId", payload.transactionId);
    if (payload.note?.trim()) {
      formData.append("note", payload.note.trim());
    }
    await appendProfilePhotoToFormData(formData, "paymentProof", proofAsset);

    return sendMultipartRequest<{
      confirmationId: string;
      id: string;
      status: string;
      amountPaid: number;
      transactionId: string;
      paymentProof: string;
    }>({
      endpoint: `${getApiBaseUrl()}/vendors/topups/${topUpRequestId}/confirm-payment`,
      method: "POST",
      token,
      formData,
    });
  });
};

// =============================================================================
// INCOMING CLIENT PAYMENTS
// =============================================================================

export const getIncomingPaymentRequestsApi = (
  token: string,
  params: { page?: number; limit?: number; status?: string } = {}
) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return authedJsonRequest<{
    transactions: ClientPaymentRequestItem[];
    pagination: PaginationMeta;
  }>(token, `/vendors/payment-requests${suffix}`);
};

export const approveIncomingPaymentApi = (token: string, paymentId: string) =>
  authedJsonRequest<{
    transactionId: string;
    status: string;
    approvedAmount: number;
    commissionAmount: number;
    vendorCommissionBalance: number;
  }>(token, `/vendors/payment/${paymentId}/approve`, { method: "POST" });

export const rejectIncomingPaymentApi = (
  token: string,
  paymentId: string,
  reason?: string
) =>
  authedJsonRequest<{
    transactionId: string;
    status: string;
    rejectionReason: string;
  }>(token, `/vendors/payment/${paymentId}/reject`, {
    method: "POST",
    body: reason ? { reason } : {},
  });

// =============================================================================
// COMMISSION WITHDRAWALS
// =============================================================================

export const getWithdrawalEligibilityApi = (token: string) =>
  authedJsonRequest<{ eligibility: VendorWithdrawalEligibilityReport }>(
    token,
    "/vendors/withdrawals/eligibility"
  ).then((d) => d.eligibility);

export const getWithdrawalsApi = (
  token: string,
  params: { page?: number; limit?: number; status?: string } = {}
) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return authedJsonRequest<{
    withdrawals: VendorWithdrawalItem[];
    summary: {
      commissionBalance: number;
      totalCommissionEarned: number;
      totalWithdrawn: number;
      minWithdrawalLimit: number;
      minWithdrawalAmount?: number;
      availableWalletBalance?: number;
      pendingReservedAmount?: number;
      eligibleWithdrawalAmount?: number;
      silverVAchievementCount?: number;
      requiredAchievements?: number;
      isWithdrawalEligible?: boolean;
      hasVerifiedBankAccount?: boolean;
      isVendorVerified?: boolean;
      canSubmitWithdrawal?: boolean;
      statusMessage?: string;
    };
    eligibility?: VendorWithdrawalEligibilityReport;
    pagination: PaginationMeta;
  }>(token, `/vendors/withdrawals${suffix}`);
};

export const createWithdrawalApi = (
  token: string,
  payload: {
    amount: number;
    destinationType: "bank" | "wallet";
    selectedAccountId?: string;
    isManualDestination?: boolean;
    destinationDetails?: Record<string, unknown>;
    notes?: string;
  }
) =>
  authedJsonRequest<{ withdrawal: VendorWithdrawalItem }>(
    token,
    "/vendors/withdrawals",
    { method: "POST", body: payload }
  );

export const approveWithdrawalApi = (token: string, withdrawalId: string) =>
  authedJsonRequest<{
    withdrawal: VendorWithdrawalItem;
    commissionBalance: number;
    totalWithdrawn: number;
  }>(token, `/vendors/withdrawals/${withdrawalId}/approve`, {
    method: "POST",
  });

export const rejectWithdrawalApi = (
  token: string,
  withdrawalId: string,
  rejectionReason?: string
) =>
  authedJsonRequest<{ withdrawal: VendorWithdrawalItem }>(
    token,
    `/vendors/withdrawals/${withdrawalId}/reject`,
    {
      method: "POST",
      body: rejectionReason ? { rejectionReason } : {},
    }
  );

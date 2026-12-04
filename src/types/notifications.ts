export type NotificationCategory =
  | "payment"
  | "admin_response"
  | "withdrawal"
  | "wallet"
  | "kyc"
  | "account"
  | "tier"
  | "announcement"
  | "maintenance"
  | "promotion"
  | "system";

export type NotificationPriority = "low" | "default" | "high" | "critical";

export type PushPermissionState =
  | "undetermined"
  | "granted"
  | "provisional"
  | "denied"
  | "unavailable";

export interface MoffinNotificationData {
  category?: NotificationCategory | string;
  type?: string;
  screen?: string | null;
  priority?: NotificationPriority | string;
  imageUrl?: string | null;
  notificationId?: string;
  broadcastId?: string | null;
  relatedTransactionId?: string | null;
  transactionId?: string;
  transactionNumber?: string | null;
  externalTransactionId?: string | null;
  topUpRequestId?: string;
  topUpId?: string;
  confirmationId?: string;
  withdrawalId?: string;
  documentId?: string;
  amount?: number;
  approvedAmount?: number;
  creditedAmount?: number;
  commissionAmount?: number;
  walletBalance?: number;
  balanceAfter?: number;
  availableBalance?: number;
  withdrawalStatus?: string;
  rejectionReason?: string;
  failureReason?: string;
  reason?: string;
  currentTier?: string;
  previousTier?: string;
  silverVAchievementCount?: number;
  isWithdrawalEligible?: boolean;
  adminMessage?: string | null;
  createdAt?: string;
  [key: string]: unknown;
}

export interface AppNotificationItem {
  id: string;
  category: NotificationCategory;
  type: string;
  title: string;
  body: string;
  priority?: NotificationPriority | string;
  imageUrl?: string | null;
  screen: string | null;
  relatedTransactionId?: string | null;
  broadcastId?: string | null;
  data: MoffinNotificationData;
  isRead: boolean;
  readAt: string | null;
  pushSent: boolean;
  createdAt: string;
}

export interface RegisterPushTokenPayload {
  expoPushToken: string;
  platform: "ios" | "android" | "web";
  deviceId?: string | null;
  deviceName?: string | null;
  appVersion?: string | null;
}

export interface NotificationListResponse {
  notifications: AppNotificationItem[];
  unreadCount: number;
  activeDevicesCount: number;
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export type RealVendorRoute =
  | "/(vendor)/dashboard"
  | "/(vendor)/commission"
  | "/(vendor)/statement"
  | "/(vendor)/profile"
  | "/Screens/vendor/topups"
  | "/Screens/vendor/withdrawals"
  | "/Screens/vendor/documents"
  | "/Screens/vendor/tiers"
  | "/Screens/vendor/wallets"
  | "/Screens/vendor/bank-accounts";

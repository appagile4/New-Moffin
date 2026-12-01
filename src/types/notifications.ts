export type NotificationCategory =
  | "payment"
  | "admin_response"
  | "withdrawal"
  | "kyc"
  | "account"
  | "tier"
  | "announcement";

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
  notificationId?: string;
  transactionId?: string;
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
  rejectionReason?: string;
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
  screen: string | null;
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

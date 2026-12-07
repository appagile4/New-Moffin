import {
  openAppNotificationSettingsAsync,
  resolveNotificationRoute,
} from "@/services/pushNotifications";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  deleteNotificationThunk,
  fetchNotificationsInboxThunk,
  markAllNotificationsReadThunk,
  markNotificationReadThunk,
  setNotificationsEnabledThunk,
  syncPushRegistrationThunk,
} from "@/store/slices/notificationsSlice";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import type {
  AppNotificationItem,
  NotificationCategory,
} from "@/types/notifications";
import { CardListSkeleton } from "@/components/vendor/VendorSkeletons";
import { getBottomSafePadding } from "@/utils/layout";
import { formatDateTimeLabel } from "@/utils/walletMetrics";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

interface NotificationCenterModalProps {
  visible: boolean;
  onClose: () => void;
  pendingTransactionsCount?: number;
}

type FilterKey =
  | "all"
  | "wallet_group"
  | "admin_response"
  | "withdrawal"
  | "account_group"
  | "broadcast_group";

const FILTER_TABS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "wallet_group", label: "Wallet & Pay" },
  { key: "admin_response", label: "Admin" },
  { key: "withdrawal", label: "Payouts" },
  { key: "account_group", label: "KYC & Tiers" },
  { key: "broadcast_group", label: "Broadcasts" },
];

type CategoryVisual = {
  bg: string;
  fg: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
};

const CATEGORY_VISUALS: Record<NotificationCategory, CategoryVisual> = {
  payment: {
    bg: "#DCFCE7",
    fg: "#15803D",
    icon: "wallet-outline",
    label: "Payment",
  },
  wallet: {
    bg: "#ECFDF5",
    fg: "#047857",
    icon: "card-outline",
    label: "Wallet",
  },
  admin_response: {
    bg: "#E0E7FF",
    fg: "#2621F3",
    icon: "shield-checkmark-outline",
    label: "Admin Response",
  },
  withdrawal: {
    bg: "#F3E8FF",
    fg: "#7E22CE",
    icon: "cash-outline",
    label: "Withdrawal",
  },
  kyc: {
    bg: "#CCFBF1",
    fg: "#0F766E",
    icon: "document-text-outline",
    label: "KYC",
  },
  tier: {
    bg: "#FEF3C7",
    fg: "#B45309",
    icon: "trophy-outline",
    label: "Tier",
  },
  account: {
    bg: "#DBEAFE",
    fg: "#1D4ED8",
    icon: "person-outline",
    label: "Account",
  },
  maintenance: {
    bg: "#FFEDD5",
    fg: "#C2410C",
    icon: "construct-outline",
    label: "Maintenance",
  },
  promotion: {
    bg: "#FCE7F3",
    fg: "#BE185D",
    icon: "sparkles-outline",
    label: "Offer & Promo",
  },
  system: {
    bg: "#E2E8F0",
    fg: "#334155",
    icon: "notifications-outline",
    label: "System Alert",
  },
  announcement: {
    bg: "#EEF2FF",
    fg: "#3730A3",
    icon: "megaphone-outline",
    label: "Announcement",
  },
};

const getCategoryVisual = (category: NotificationCategory): CategoryVisual =>
  CATEGORY_VISUALS[category] ?? CATEGORY_VISUALS.announcement;

const BROADCAST_CATEGORIES = new Set<NotificationCategory>([
  "announcement",
  "maintenance",
  "promotion",
  "system",
]);

export function NotificationCenterModal({
  visible,
  onClose,
  pendingTransactionsCount = 0,
}: NotificationCenterModalProps) {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const vendor = useAppSelector((state) => state.vendorAuth.vendor);
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const {
    items,
    unreadCount,
    pagination,
    permissionState,
    expoPushToken,
    statusNote,
    notificationsEnabled,
    isLoadingInbox,
    isLoadingMoreInbox,
    isRegistering,
  } = useAppSelector((state) => state.notifications);

  const [filter, setFilter] = useState<FilterKey>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const selectedItem = useMemo(
    () => (selectedId ? items.find((i) => i.id === selectedId) ?? null : null),
    [items, selectedId]
  );

  const filteredItems = useMemo(() => {
    if (filter === "all") return items;
    if (filter === "wallet_group") {
      return items.filter(
        (i) => i.category === "payment" || i.category === "wallet"
      );
    }
    if (filter === "account_group") {
      return items.filter(
        (i) =>
          i.category === "kyc" ||
          i.category === "account" ||
          i.category === "tier"
      );
    }
    if (filter === "broadcast_group") {
      return items.filter((i) => BROADCAST_CATEGORIES.has(i.category));
    }
    return items.filter((i) => i.category === filter);
  }, [filter, items]);

  const handleClose = () => {
    setSelectedId(null);
    onClose();
  };

  const handleRefresh = () => {
    if (!token) return;
    void dispatch(fetchNotificationsInboxThunk({ token }));
  };

  const handleEnablePush = async () => {
    if (!token || !vendor?.id) return;
    if (!notificationsEnabled) {
      await dispatch(
        setNotificationsEnabledThunk({
          enabled: true,
          authToken: token,
          userId: vendor.id,
        })
      );
      return;
    }
    if (permissionState === "denied") {
      await openAppNotificationSettingsAsync();
      return;
    }
    await dispatch(
      syncPushRegistrationThunk({
        authToken: token,
        userId: vendor.id,
        allowPrompt: true,
        forcePrompt: true,
        forceReRegister: true,
      }),
    );
  };

  const handleOpenDetail = (item: AppNotificationItem) => {
    if (token && !item.isRead) {
      void dispatch(
        markNotificationReadThunk({ token, notificationId: item.id }),
      );
    }
    setSelectedId(item.id);
  };

  const handleNavigateItem = (item: AppNotificationItem) => {
    if (token && !item.isRead) {
      void dispatch(
        markNotificationReadThunk({ token, notificationId: item.id }),
      );
    }
    const route = resolveNotificationRoute(item.data, item.screen);
    handleClose();
    router.push(route);
  };

  const handleDeleteItem = async (item: AppNotificationItem) => {
    if (!token || deletingId) return;
    setDeletingId(item.id);
    try {
      await dispatch(
        deleteNotificationThunk({ token, notificationId: item.id })
      ).unwrap();
      if (selectedId === item.id) {
        setSelectedId(null);
      }
    } catch {
      // keep item intact on network failure
    } finally {
      setDeletingId(null);
    }
  };

  const isPushReady =
    notificationsEnabled &&
    (permissionState === "granted" || permissionState === "provisional") &&
    Boolean(expoPushToken);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <SafeAreaView
        style={styles.safeArea}
        edges={["top", "left", "right", "bottom"]}
      >
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            {selectedItem ? (
              <Pressable
                style={styles.backBtn}
                onPress={() => setSelectedId(null)}
              >
                <Ionicons name="arrow-back" size={18} color="#0F172A" />
              </Pressable>
            ) : null}
            <View>
              <Text style={styles.headerTitle}>
                {selectedItem ? "Notification Details" : "Notifications"}
              </Text>
              <Text style={styles.headerSub}>
                {selectedItem
                  ? formatDateTimeLabel(selectedItem.createdAt)
                  : `${unreadCount} unread · ${pagination.total || items.length} total updates`}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            {!selectedItem && unreadCount > 0 && token ? (
              <Pressable
                style={styles.markAllBtn}
                onPress={() =>
                  void dispatch(markAllNotificationsReadThunk(token))
                }
              >
                <Text style={styles.markAllText}>Mark all read</Text>
              </Pressable>
            ) : null}

            <Pressable style={styles.closeBtn} onPress={handleClose}>
              <Ionicons name="close" size={20} color="#0F172A" />
            </Pressable>
          </View>
        </View>

        {selectedItem ? (() => {
          const visual = getCategoryVisual(selectedItem.category);
          const imageUri =
            selectedItem.imageUrl ||
            (typeof selectedItem.data?.imageUrl === "string"
              ? selectedItem.data.imageUrl
              : null);
          const priority = String(
            selectedItem.priority || selectedItem.data?.priority || "default"
          ).toLowerCase();
          const rawAmount =
            selectedItem.data?.amount ??
            selectedItem.data?.approvedAmount ??
            selectedItem.data?.creditedAmount ??
            selectedItem.data?.commissionAmount;
          const rawBalance =
            selectedItem.data?.availableBalance ??
            selectedItem.data?.walletBalance ??
            selectedItem.data?.balanceAfter;
          const txRef =
            (typeof selectedItem.data?.transactionNumber === "string"
              ? selectedItem.data.transactionNumber
              : null) ||
            selectedItem.relatedTransactionId ||
            (typeof selectedItem.data?.transactionId === "string"
              ? selectedItem.data.transactionId
              : null);
          const reason =
            (typeof selectedItem.data?.rejectionReason === "string"
              ? selectedItem.data.rejectionReason
              : null) ||
            (typeof selectedItem.data?.failureReason === "string"
              ? selectedItem.data.failureReason
              : null) ||
            (typeof selectedItem.data?.reason === "string"
              ? selectedItem.data.reason
              : null);

          return (
            <ScrollView
              style={styles.list}
              contentContainerStyle={[
                styles.detailContent,
                { paddingBottom: getBottomSafePadding(insets) },
              ]}
            >
              <View style={styles.detailCard}>
                <View style={styles.detailBadgeRow}>
                  <View
                    style={[
                      styles.detailCategoryPill,
                      { backgroundColor: visual.bg },
                    ]}
                  >
                    <Ionicons name={visual.icon} size={14} color={visual.fg} />
                    <Text
                      style={[
                        styles.detailCategoryText,
                        { color: visual.fg },
                      ]}
                    >
                      {visual.label}
                    </Text>
                  </View>

                  {priority === "high" || priority === "critical" ? (
                    <View
                      style={[
                        styles.priorityBadge,
                        priority === "critical"
                          ? styles.priorityCritical
                          : styles.priorityHigh,
                      ]}
                    >
                      <Text
                        style={[
                          styles.priorityText,
                          priority === "critical"
                            ? styles.priorityTextCritical
                            : styles.priorityTextHigh,
                        ]}
                      >
                        {priority.toUpperCase()}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={styles.detailTitle}>{selectedItem.title}</Text>

                {imageUri ? (
                  <Image
                    source={{ uri: imageUri }}
                    style={styles.detailImage}
                    resizeMode="cover"
                  />
                ) : null}

                <Text selectable style={styles.detailBody}>
                  {selectedItem.body}
                </Text>

                {rawAmount !== undefined ||
                rawBalance !== undefined ||
                txRef ||
                reason ? (
                  <View style={styles.metaBox}>
                    {typeof rawAmount === "number" ? (
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Amount</Text>
                        <Text style={styles.metaValue}>
                          {formatAmountForCurrency(rawAmount, currency)}
                        </Text>
                      </View>
                    ) : null}
                    {typeof rawBalance === "number" ? (
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Available Balance</Text>
                        <Text style={styles.metaValue}>
                          {formatAmountForCurrency(rawBalance, currency)}
                        </Text>
                      </View>
                    ) : null}
                    {txRef ? (
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Reference</Text>
                        <Text selectable style={styles.metaMono}>
                          {txRef}
                        </Text>
                      </View>
                    ) : null}
                    {reason ? (
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Note / Reason</Text>
                        <Text style={styles.metaReason}>{reason}</Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.detailActions}>
                  <Pressable
                    style={styles.detailPrimaryBtn}
                    onPress={() => handleNavigateItem(selectedItem)}
                  >
                    <Ionicons
                      name="open-outline"
                      size={16}
                      color="#FFFFFF"
                    />
                    <Text style={styles.detailPrimaryBtnText}>
                      Open Related Screen
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.detailDeleteBtn}
                    disabled={deletingId === selectedItem.id}
                    onPress={() => void handleDeleteItem(selectedItem)}
                  >
                    {deletingId === selectedItem.id ? (
                      <ActivityIndicator size="small" color="#DC2626" />
                    ) : (
                      <>
                        <Ionicons
                          name="trash-outline"
                          size={16}
                          color="#DC2626"
                        />
                        <Text style={styles.detailDeleteBtnText}>Delete</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </View>
            </ScrollView>
          );
        })() : (
          <>
            {!isPushReady ? (
              <View style={styles.statusCard}>
                <View style={styles.statusLeft}>
                  <View
                    style={[
                      styles.statusDot,
                      {
                        backgroundColor:
                          permissionState === "denied" ? "#DC2626" : "#F59E0B",
                      },
                    ]}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.statusTitle}>
                      {!notificationsEnabled
                        ? "Notifications Turned Off"
                        : permissionState === "denied"
                          ? "Push Notifications Disabled"
                          : "Enable Device Push Notifications"}
                    </Text>
                    <Text style={styles.statusDesc}>
                      {statusNote ||
                        "Receive instant background & lockscreen alerts for payments, top-ups, and payouts."}
                    </Text>
                  </View>
                </View>
                <View style={styles.statusButtons}>
                  <Pressable
                    style={styles.enableBtn}
                    onPress={handleEnablePush}
                    disabled={isRegistering}
                  >
                    {isRegistering ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.enableBtnText}>
                        {permissionState === "denied"
                          ? "Open Settings"
                          : "Enable Push"}
                      </Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : null}

            {pendingTransactionsCount > 0 ? (
              <Pressable
                style={styles.pendingBanner}
                onPress={() => {
                  handleClose();
                  router.push("/(vendor)/statement");
                }}
              >
                <Ionicons name="time-outline" size={16} color="#B45309" />
                <Text style={styles.pendingBannerText}>
                  {pendingTransactionsCount} transaction approval
                  {pendingTransactionsCount === 1 ? "" : "s"} pending in
                  Statement
                </Text>
                <Ionicons name="chevron-forward" size={15} color="#B45309" />
              </Pressable>
            ) : null}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.filterScroll}
              contentContainerStyle={styles.filterRow}
            >
              {FILTER_TABS.map((tab) => {
                const active = filter === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    style={[
                      styles.filterChip,
                      active ? styles.filterChipActive : null,
                    ]}
                    onPress={() => setFilter(tab.key)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active ? styles.filterChipTextActive : null,
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <ScrollView
              style={styles.list}
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: getBottomSafePadding(insets) },
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={isLoadingInbox && !isLoadingMoreInbox}
                  onRefresh={handleRefresh}
                />
              }
            >
              {isLoadingInbox && items.length === 0 ? (
                <CardListSkeleton count={4} />
              ) : filteredItems.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons
                    name="notifications-off-outline"
                    size={34}
                    color="#94A3B8"
                  />
                  <Text style={styles.emptyTitle}>
                    No notifications in this category
                  </Text>
                  <Text style={styles.emptyText}>
                    Payment receipts, wallet updates, admin responses, payouts,
                    and platform broadcasts appear here automatically.
                  </Text>
                </View>
              ) : (
                <>
                  {filteredItems.map((item) => {
                    const visual = getCategoryVisual(item.category);
                    const thumbUri =
                      item.imageUrl ||
                      (typeof item.data?.imageUrl === "string"
                        ? item.data.imageUrl
                        : null);
                    return (
                      <Pressable
                        key={item.id}
                        style={[
                          styles.itemCard,
                          !item.isRead ? styles.itemCardUnread : null,
                        ]}
                        onPress={() => handleOpenDetail(item)}
                      >
                        <View
                          style={[
                            styles.itemIconWrap,
                            { backgroundColor: visual.bg },
                          ]}
                        >
                          <Ionicons
                            name={visual.icon}
                            size={18}
                            color={visual.fg}
                          />
                        </View>

                        <View style={styles.itemBodyWrap}>
                          <View style={styles.itemTop}>
                            <Text
                              style={[styles.itemCategory, { color: visual.fg }]}
                            >
                              {visual.label}
                            </Text>
                            <View style={styles.itemTimeWrap}>
                              <Text style={styles.itemTime}>
                                {formatDateTimeLabel(item.createdAt)}
                              </Text>
                              {!item.isRead ? (
                                <View style={styles.unreadDot} />
                              ) : null}
                              {token ? (
                                <Pressable
                                  hitSlop={8}
                                  disabled={deletingId === item.id}
                                  onPress={(e) => {
                                    e.stopPropagation?.();
                                    void handleDeleteItem(item);
                                  }}
                                >
                                  {deletingId === item.id ? (
                                    <ActivityIndicator
                                      size="small"
                                      color="#94A3B8"
                                    />
                                  ) : (
                                    <Ionicons
                                      name="trash-outline"
                                      size={14}
                                      color="#94A3B8"
                                    />
                                  )}
                                </Pressable>
                              ) : null}
                            </View>
                          </View>

                          <Text style={styles.itemTitle}>{item.title}</Text>
                          <Text numberOfLines={3} style={styles.itemBody}>
                            {item.body}
                          </Text>
                          {thumbUri ? (
                            <Image
                              source={{ uri: thumbUri }}
                              style={styles.itemThumb}
                              resizeMode="cover"
                            />
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })}

                  {token && pagination.page < pagination.totalPages ? (
                    <Pressable
                      style={styles.loadMoreBtn}
                      disabled={isLoadingMoreInbox}
                      onPress={() => {
                        void dispatch(
                          fetchNotificationsInboxThunk({
                            token,
                            page: pagination.page + 1,
                            limit: pagination.limit || 25,
                            append: true,
                          }),
                        );
                      }}
                    >
                      {isLoadingMoreInbox ? (
                        <ActivityIndicator size="small" color="#2621F3" />
                      ) : (
                        <Text style={styles.loadMoreBtnText}>
                          Load More Notifications ({items.length} /{" "}
                          {pagination.total})
                        </Text>
                      )}
                    </Pressable>
                  ) : null}
                </>
              )}
            </ScrollView>
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0F172A",
  },
  headerSub: {
    fontSize: 12.5,
    color: "#64748B",
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  markAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#EEF2FF",
  },
  markAllText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2621F3",
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
    justifyContent: "center",
    alignItems: "center",
  },
  statusCard: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  statusLeft: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginTop: 5,
  },
  statusTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#0F172A",
  },
  statusDesc: {
    fontSize: 12,
    color: "#64748B",
    marginTop: 2,
    lineHeight: 16,
  },
  statusButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  enableBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: "#2621F3",
  },
  enableBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  pendingBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  pendingBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: "#B45309",
  },
  filterScroll: {
    maxHeight: 46,
    marginTop: 10,
  },
  filterRow: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: "center",
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  filterChipActive: {
    backgroundColor: "#2621F3",
    borderColor: "#2621F3",
  },
  filterChipText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#475569",
  },
  filterChipTextActive: {
    color: "#FFFFFF",
  },
  list: {
    flex: 1,
    marginTop: 8,
  },
  listContent: {
    padding: 16,
    paddingBottom: 28,
    gap: 10,
  },
  itemCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 13,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 11,
  },
  itemCardUnread: {
    backgroundColor: "#F8FAFF",
    borderColor: "#C7D2FE",
  },
  itemIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 1,
  },
  itemBodyWrap: {
    flex: 1,
  },
  itemTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 3,
    gap: 6,
  },
  itemCategory: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.35,
  },
  itemTimeWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  itemTime: {
    fontSize: 11,
    color: "#94A3B8",
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#2621F3",
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
  },
  itemBody: {
    fontSize: 12.5,
    color: "#475569",
    marginTop: 3,
    lineHeight: 18,
  },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#334155",
  },
  emptyText: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 18,
  },
  loadMoreBtn: {
    marginTop: 6,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#C7D2FE",
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#2621F3",
  },
  itemThumb: {
    marginTop: 8,
    width: "100%",
    height: 110,
    borderRadius: 10,
    backgroundColor: "#E2E8F0",
  },
  detailContent: {
    padding: 16,
    gap: 12,
  },
  detailCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    gap: 12,
  },
  detailBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  detailCategoryPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  detailCategoryText: {
    fontSize: 11.5,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  priorityBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  priorityHigh: {
    backgroundColor: "#FEF3C7",
  },
  priorityCritical: {
    backgroundColor: "#FEE2E2",
  },
  priorityText: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  priorityTextHigh: {
    color: "#B45309",
  },
  priorityTextCritical: {
    color: "#B91C1C",
  },
  detailTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0F172A",
    lineHeight: 24,
  },
  detailImage: {
    width: "100%",
    height: 180,
    borderRadius: 12,
    backgroundColor: "#E2E8F0",
  },
  detailBody: {
    fontSize: 14,
    color: "#334155",
    lineHeight: 21,
  },
  metaBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    gap: 8,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  metaLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748B",
  },
  metaValue: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0F172A",
  },
  metaMono: {
    fontSize: 12,
    fontWeight: "600",
    color: "#1E293B",
    flexShrink: 1,
    textAlign: "right",
  },
  metaReason: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#B91C1C",
    flex: 1,
    textAlign: "right",
  },
  detailActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 4,
  },
  detailPrimaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#2621F3",
    borderRadius: 12,
    paddingVertical: 12,
  },
  detailPrimaryBtnText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "700",
  },
  detailDeleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  detailDeleteBtnText: {
    color: "#DC2626",
    fontSize: 13.5,
    fontWeight: "700",
  },
});

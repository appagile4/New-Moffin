import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  openAppNotificationSettingsAsync,
  resolveNotificationRoute,
} from "@/services/pushNotifications";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  fetchNotificationsInboxThunk,
  markAllNotificationsReadThunk,
  markNotificationReadThunk,
  sendSelfTestPushThunk,
  syncPushRegistrationThunk,
} from "@/store/slices/notificationsSlice";
import type {
  AppNotificationItem,
  NotificationCategory,
} from "@/types/notifications";
import { formatDateTimeLabel } from "@/utils/walletMetrics";

interface NotificationCenterModalProps {
  visible: boolean;
  onClose: () => void;
  pendingTransactionsCount?: number;
}

type FilterKey = "all" | "payment" | "admin_response" | "withdrawal" | "account_group";

const FILTER_TABS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "payment", label: "Payments" },
  { key: "admin_response", label: "Admin" },
  { key: "withdrawal", label: "Payouts" },
  { key: "account_group", label: "KYC & Tiers" },
];

const getCategoryVisual = (category: NotificationCategory) => {
  switch (category) {
    case "payment":
      return {
        bg: "#DCFCE7",
        fg: "#15803D",
        icon: "wallet-outline" as const,
        label: "Payment",
      };
    case "admin_response":
      return {
        bg: "#E0E7FF",
        fg: "#2621F3",
        icon: "shield-checkmark-outline" as const,
        label: "Admin Response",
      };
    case "withdrawal":
      return {
        bg: "#F3E8FF",
        fg: "#7E22CE",
        icon: "cash-outline" as const,
        label: "Withdrawal",
      };
    case "kyc":
      return {
        bg: "#CCFBF1",
        fg: "#0F766E",
        icon: "document-text-outline" as const,
        label: "KYC",
      };
    case "tier":
      return {
        bg: "#FEF3C7",
        fg: "#B45309",
        icon: "trophy-outline" as const,
        label: "Tier",
      };
    case "account":
      return {
        bg: "#DBEAFE",
        fg: "#1D4ED8",
        icon: "person-outline" as const,
        label: "Account",
      };
    default:
      return {
        bg: "#F1F5F9",
        fg: "#334155",
        icon: "megaphone-outline" as const,
        label: "Announcement",
      };
  }
};

export function NotificationCenterModal({
  visible,
  onClose,
  pendingTransactionsCount = 0,
}: NotificationCenterModalProps) {
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const vendor = useAppSelector((state) => state.vendorAuth.vendor);
  const {
    items,
    unreadCount,
    permissionState,
    expoPushToken,
    statusNote,
    isLoadingInbox,
    isRegistering,
    isSendingTest,
  } = useAppSelector((state) => state.notifications);

  const [filter, setFilter] = useState<FilterKey>("all");
  const [testFeedback, setTestFeedback] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    if (filter === "all") return items;
    if (filter === "account_group") {
      return items.filter(
        (i) =>
          i.category === "kyc" ||
          i.category === "account" ||
          i.category === "tier" ||
          i.category === "announcement"
      );
    }
    return items.filter((i) => i.category === filter);
  }, [filter, items]);

  const handleRefresh = () => {
    if (!token) return;
    setTestFeedback(null);
    void dispatch(fetchNotificationsInboxThunk({ token }));
  };

  const handleEnablePush = async () => {
    if (!token || !vendor?.id) return;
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
      })
    );
  };

  const handleSendTest = async () => {
    if (!token || isSendingTest) return;
    setTestFeedback(null);
    const res = await dispatch(sendSelfTestPushThunk(token));
    if (sendSelfTestPushThunk.fulfilled.match(res)) {
      await dispatch(fetchNotificationsInboxThunk({ token }));
      setTestFeedback(
        res.payload.pushDispatched > 0
          ? "Test push sent to your device notification panel."
          : "Saved to in-app inbox. Use an EAS dev build on a physical device to trigger OS tray push."
      );
    }
  };

  const handleTapItem = (item: AppNotificationItem) => {
    if (token && !item.isRead) {
      void dispatch(
        markNotificationReadThunk({ token, notificationId: item.id })
      );
    }
    const route = resolveNotificationRoute(item.data, item.screen);
    onClose();
    router.push(route);
  };

  const isPushReady =
    (permissionState === "granted" || permissionState === "provisional") &&
    Boolean(expoPushToken);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right", "bottom"]}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Notifications</Text>
            <Text style={styles.headerSub}>
              {unreadCount} unread · {items.length} total updates
            </Text>
          </View>

          <View style={styles.headerActions}>
            {unreadCount > 0 && token ? (
              <Pressable
                style={styles.markAllBtn}
                onPress={() => void dispatch(markAllNotificationsReadThunk(token))}
              >
                <Text style={styles.markAllText}>Mark all read</Text>
              </Pressable>
            ) : null}

            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color="#0F172A" />
            </Pressable>
          </View>
        </View>

        <View style={styles.statusCard}>
          <View style={styles.statusLeft}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isPushReady ? "#16A34A" : "#D97706" },
              ]}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>
                {isPushReady
                  ? "Device Push Alerts Enabled"
                  : permissionState === "denied"
                    ? "Push Permission Disabled"
                    : "Device Push Setup Pending"}
              </Text>
              <Text style={styles.statusDesc} numberOfLines={2}>
                {isPushReady
                  ? "Payments, admin replies, and payouts arrive even when screen is off or app is closed."
                  : statusNote ||
                    "Enable notifications so your device receives lock-screen payment & admin alerts."}
              </Text>
            </View>
          </View>

          <View style={styles.statusButtons}>
            {!isPushReady ? (
              <Pressable
                style={styles.enableBtn}
                onPress={() => void handleEnablePush()}
                disabled={isRegistering}
              >
                <Text style={styles.enableBtnText}>
                  {isRegistering
                    ? "Syncing..."
                    : permissionState === "denied"
                      ? "Settings"
                      : "Enable"}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              style={styles.testBtn}
              onPress={() => void handleSendTest()}
              disabled={isSendingTest}
            >
              <Text style={styles.testBtnText}>
                {isSendingTest ? "Sending..." : "Test Push"}
              </Text>
            </Pressable>
          </View>
        </View>

        {testFeedback ? (
          <View style={styles.feedbackBar}>
            <Ionicons name="checkmark-circle" size={15} color="#15803D" />
            <Text style={styles.feedbackText}>{testFeedback}</Text>
          </View>
        ) : null}

        {pendingTransactionsCount > 0 ? (
          <Pressable
            style={styles.pendingBanner}
            onPress={() => {
              onClose();
              router.push("/(vendor)/statement");
            }}
          >
            <Ionicons name="time-outline" size={16} color="#B45309" />
            <Text style={styles.pendingBannerText}>
              {pendingTransactionsCount} transaction approval
              {pendingTransactionsCount === 1 ? "" : "s"} pending in Statement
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
                style={[styles.filterChip, active ? styles.filterChipActive : null]}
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
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={isLoadingInbox} onRefresh={handleRefresh} />
          }
        >
          {isLoadingInbox && items.length === 0 ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator size="small" color="#2621F3" />
              <Text style={styles.emptyText}>Loading notifications...</Text>
            </View>
          ) : filteredItems.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons
                name="notifications-off-outline"
                size={34}
                color="#94A3B8"
              />
              <Text style={styles.emptyTitle}>No notifications in this category</Text>
              <Text style={styles.emptyText}>
                Payment receipts, admin top-up responses, payouts, and KYC updates appear here automatically.
              </Text>
            </View>
          ) : (
            filteredItems.map((item) => {
              const visual = getCategoryVisual(item.category);
              return (
                <Pressable
                  key={item.id}
                  style={[
                    styles.itemCard,
                    !item.isRead ? styles.itemCardUnread : null,
                  ]}
                  onPress={() => handleTapItem(item)}
                >
                  <View
                    style={[styles.itemIconWrap, { backgroundColor: visual.bg }]}
                  >
                    <Ionicons name={visual.icon} size={18} color={visual.fg} />
                  </View>

                  <View style={styles.itemBodyWrap}>
                    <View style={styles.itemTop}>
                      <Text style={[styles.itemCategory, { color: visual.fg }]}>
                        {visual.label}
                      </Text>
                      <View style={styles.itemTimeWrap}>
                        <Text style={styles.itemTime}>
                          {formatDateTimeLabel(item.createdAt)}
                        </Text>
                        {!item.isRead ? <View style={styles.unreadDot} /> : null}
                      </View>
                    </View>

                    <Text style={styles.itemTitle}>{item.title}</Text>
                    <Text style={styles.itemBody}>{item.body}</Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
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
  testBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: "#F1F5F9",
  },
  testBtnText: {
    color: "#0F172A",
    fontSize: 12,
    fontWeight: "700",
  },
  feedbackBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#ECFDF5",
  },
  feedbackText: {
    flex: 1,
    fontSize: 12,
    color: "#15803D",
    fontWeight: "600",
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
});

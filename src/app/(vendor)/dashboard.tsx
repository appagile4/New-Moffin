import { BalanceHeroCard } from "@/components/vendor/BalanceHeroCard";
import { QuickActionModal } from "@/components/vendor/QuickActionModal";
import { TransactionRowCard } from "@/components/vendor/TransactionRowCard";
import { VendorHeaderBar } from "@/components/vendor/VendorHeaderBar";
import { DashboardSkeletonView } from "@/components/vendor/VendorSkeletons";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  fetchDashboardBundleThunk,
  fetchOverviewStatsThunk,
} from "@/store/slices/vendorPortalSlice";
import {
  formatAmountForCurrency,
  type OverviewPeriod,
  setOverviewPeriod,
  toApiTimeframe,
} from "@/store/slices/vendorWalletSlice";
import { getBottomSafePadding } from "@/utils/layout";
import {
  buildUnifiedVendorTransactions,
  computeWalletSummaryFromBackend,
} from "@/utils/walletMetrics";
import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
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

interface PeriodOption {
  key: OverviewPeriod;
  label: string;
}

const PERIOD_OPTIONS: PeriodOption[] = [
  { key: "this_month", label: "This Month" },
  { key: "this_week", label: "This Week" },
  { key: "all_time", label: "All Time" },
];

export default function VendorDashboardScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const { currency, period } = useAppSelector((state) => state.vendorWallet);
  const {
    wallet,
    overviewStats,
    topUps,
    incomingPayments,
    withdrawals,
    isLoadingDashboard,
    error: portalError,
  } = useAppSelector((state) => state.vendorPortal);

  const [showHubModal, setShowHubModal] = useState(false);

  useEffect(() => {
    if (token) {
      void dispatch(
        fetchDashboardBundleThunk({ timeframe: toApiTimeframe(period) }),
      );
    }
  }, [dispatch, token, period]);

  const unifiedTransactions = useMemo(
    () =>
      buildUnifiedVendorTransactions({
        topUps,
        incomingPayments,
        withdrawals,
      }),
    [topUps, incomingPayments, withdrawals],
  );

  const summary = useMemo(
    () =>
      computeWalletSummaryFromBackend({
        wallet,
        overviewStats,
        unifiedTransactions,
      }),
    [wallet, overviewStats, unifiedTransactions],
  );

  const currentPeriodLabel =
    PERIOD_OPTIONS.find((item) => item.key === period)?.label ?? "This Month";

  const handleCyclePeriod = () => {
    const idx = PERIOD_OPTIONS.findIndex((item) => item.key === period);
    const next = PERIOD_OPTIONS[(idx + 1) % PERIOD_OPTIONS.length];
    dispatch(setOverviewPeriod(next.key));
    if (token) {
      void dispatch(fetchOverviewStatsThunk(toApiTimeframe(next.key)));
    }
  };

  const handleRefresh = () => {
    if (token) {
      void dispatch(
        fetchDashboardBundleThunk({ timeframe: toApiTimeframe(period) }),
      );
    }
  };

  const overviewMetrics = [
    {
      key: "topup",
      label: "Total top up",
      amountInr: summary.totalTopupInr,
      badgeBg: "#15803D",
      icon: <Feather name="arrow-up" size={12} color="#FFFFFF" />,
    },
    {
      key: "deposit",
      label: "Total Deposit",
      amountInr: summary.totalDepositInr,
      badgeBg: "#1D4ED8",
      icon: <Feather name="arrow-down" size={12} color="#FFFFFF" />,
    },
    {
      key: "withdraw",
      label: "Total Withdraw",
      amountInr: summary.totalWithdrawInr,
      badgeBg: "#7E22CE",
      icon: <Feather name="arrow-up-right" size={12} color="#FFFFFF" />,
    },
    {
      key: "commission",
      label: "Total Commission",
      amountInr: summary.totalCommissionInr,
      badgeBg: "#EC4899",
      icon: <MaterialCommunityIcons name="percent" size={11} color="#FFFFFF" />,
    },
  ];

  const recentTransactions = unifiedTransactions.slice(0, 5);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: getBottomSafePadding(insets) },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoadingDashboard}
            onRefresh={handleRefresh}
          />
        }
      >
        <VendorHeaderBar pendingCount={summary.pendingCount} />

        {portalError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{portalError}</Text>
          </View>
        ) : null}

        {isLoadingDashboard && !wallet ? (
          <DashboardSkeletonView />
        ) : (
          <>
            <BalanceHeroCard
              totalBalanceInr={summary.totalBalanceInr}
              variant="hero"
            />

            <View style={styles.quickActionsRow}>
              <Pressable
                style={styles.quickActionCard}
                onPress={() => router.push("/Screens/vendor/topups")}
              >
                <View
                  style={[styles.quickIconBox, { backgroundColor: "#15803D" }]}
                >
                  <Feather name="arrow-up" size={21} color="#FFFFFF" />
                </View>
                <Text style={styles.quickActionLabel}>Top-up</Text>
              </Pressable>

              <Pressable
                style={styles.quickActionCard}
                onPress={() => router.navigate("/(vendor)/statement")}
              >
                <View
                  style={[styles.quickIconBox, { backgroundColor: "#1D4ED8" }]}
                >
                  <Feather name="arrow-down" size={21} color="#FFFFFF" />
                </View>
                <Text style={styles.quickActionLabel}>Deposit</Text>
              </Pressable>

              <Pressable
                style={styles.quickActionCard}
                onPress={() => router.push("/Screens/vendor/withdrawals")}
              >
                <View
                  style={[styles.quickIconBox, { backgroundColor: "#7E22CE" }]}
                >
                  <Feather name="arrow-up-right" size={21} color="#FFFFFF" />
                </View>
                <Text style={styles.quickActionLabel}>withdraw</Text>
              </Pressable>

              <Pressable
                style={styles.quickActionCard}
                onPress={() => setShowHubModal(true)}
              >
                <View
                  style={[styles.quickIconBox, { backgroundColor: "#EA580C" }]}
                >
                  <Ionicons name="swap-horizontal" size={21} color="#FFFFFF" />
                </View>
                <Text style={styles.quickActionLabel}>Transfer</Text>
              </Pressable>
            </View>

            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons name="aperture-outline" size={17} color="#111827" />
                <Text style={styles.sectionTitleText}>Live Overview</Text>
              </View>

              <Pressable style={styles.periodPill} onPress={handleCyclePeriod}>
                <Text style={styles.periodText}>{currentPeriodLabel}</Text>
                <Ionicons name="chevron-down" size={14} color="#374151" />
              </Pressable>
            </View>

            <View style={styles.overviewGrid}>
              {overviewMetrics.map((metric) => (
                <View key={metric.key} style={styles.metricCard}>
                  <View style={styles.metricHeader}>
                    <View
                      style={[
                        styles.metricMiniBadge,
                        { backgroundColor: metric.badgeBg },
                      ]}
                    >
                      {metric.icon}
                    </View>
                    <Text style={styles.metricLabel} numberOfLines={1}>
                      {metric.label}
                    </Text>
                  </View>
                  <Text style={styles.metricValue}>
                    {formatAmountForCurrency(metric.amountInr, currency)}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons name="time-outline" size={17} color="#111827" />
                <Text style={styles.sectionTitleText}>Recent Transactions</Text>
              </View>

              <Pressable
                onPress={() => router.navigate("/(vendor)/statement")}
                hitSlop={8}
              >
                <Text style={styles.viewAllText}>View All</Text>
              </Pressable>
            </View>

            {recentTransactions.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  {isLoadingDashboard
                    ? "Syncing transactions from backend..."
                    : "No recent transactions yet. Tap Top-up to start."}
                </Text>
              </View>
            ) : (
              recentTransactions.map((txn) => (
                <TransactionRowCard
                  key={`${txn.sourceKind}-${txn.id}`}
                  transaction={txn}
                />
              ))
            )}
          </>
        )}
      </ScrollView>

      <QuickActionModal
        visible={showHubModal}
        onClose={() => setShowHubModal(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F9FAFB",
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
  },
  errorBanner: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  errorBannerText: {
    fontSize: 12.5,
    color: "#B91C1C",
  },
  quickActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 20,
  },
  quickActionCard: {
    flex: 1,
    // backgroundColor: "#FFFFFF",
    // borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: "center",
    // borderWidth: 1,
    // borderColor: "#F1F5F9",
    gap: 8,
    // shadowColor: "#0F172A",
    // shadowOpacity: 0.03,
    // shadowRadius: 6,
    // shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  quickIconBox: {
    width: 42,
    height: 42,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  quickActionLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#111827",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  sectionTitleText: {
    fontSize: 14.5,
    fontWeight: "700",
    color: "#111827",
  },
  periodPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  periodText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
  },
  overviewGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 20,
  },
  metricCard: {
    width: "48.4%",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#F1F5F9",
    paddingHorizontal: 13,
    paddingVertical: 13,
    shadowColor: "#0F172A",
    shadowOpacity: 0.02,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  metricHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 8,
  },
  metricMiniBadge: {
    width: 20,
    height: 20,
    borderRadius: 5,
    justifyContent: "center",
    alignItems: "center",
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: "500",
    color: "#6B7280",
    flex: 1,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: "800",
    color: "#111827",
    letterSpacing: -0.2,
  },
  viewAllText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#2621F3",
  },
  emptyBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingVertical: 24,
    paddingHorizontal: 16,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  emptyText: {
    fontSize: 13,
    color: "#6B7280",
    textAlign: "center",
  },
});

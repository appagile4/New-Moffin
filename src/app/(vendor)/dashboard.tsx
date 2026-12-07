import { BalanceHeroCard } from "@/components/vendor/BalanceHeroCard";
import { QuickActionModal } from "@/components/vendor/QuickActionModal";
import { TransactionRowCard } from "@/components/vendor/TransactionRowCard";
import { VendorHeaderBar } from "@/components/vendor/VendorHeaderBar";
import { DashboardSkeletonView } from "@/components/vendor/VendorSkeletons";
import { useVendorDashboardTab } from "@/hooks/useVendorTabs";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import { getBottomSafePadding } from "@/utils/layout";
import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { memo, useCallback, useMemo } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

interface DashboardMetricItem {
  key: string;
  label: string;
  formattedValue: string;
  badgeBg: string;
  iconName: "arrow-up" | "arrow-down" | "arrow-up-right" | "percent";
}

const MetricCard = memo<{ item: DashboardMetricItem }>(({ item }) => (
  <View style={styles.metricCard}>
    <View style={styles.metricHeader}>
      <View style={[styles.metricMiniBadge, { backgroundColor: item.badgeBg }]}>
        {item.iconName === "percent" ? (
          <MaterialCommunityIcons name="percent" size={11} color="#FFFFFF" />
        ) : (
          <Feather name={item.iconName} size={12} color="#FFFFFF" />
        )}
      </View>
      <Text style={styles.metricLabel} numberOfLines={1}>
        {item.label}
      </Text>
    </View>
    <Text style={styles.metricValue}>{item.formattedValue}</Text>
  </View>
));
MetricCard.displayName = "MetricCard";

export default function VendorDashboardScreen() {
  const insets = useSafeAreaInsets();
  const {
    currency,
    currentPeriodLabel,
    summary,
    recentTransactions,
    isInitialLoading,
    isRefreshing,
    isSyncingEmpty,
    portalError,
    showHubModal,
    openHubModal,
    closeHubModal,
    handleCyclePeriod,
    handleRefresh,
  } = useVendorDashboardTab();

  const contentContainerStyle = useMemo(
    () => [styles.scrollContent, { paddingBottom: getBottomSafePadding(insets) }],
    [insets]
  );

  const overviewMetrics = useMemo<DashboardMetricItem[]>(
    () => [
      {
        key: "topup",
        label: "Total top up",
        formattedValue: formatAmountForCurrency(summary.totalTopupInr, currency),
        badgeBg: "#15803D",
        iconName: "arrow-up",
      },
      {
        key: "deposit",
        label: "Total Deposit",
        formattedValue: formatAmountForCurrency(
          summary.totalDepositInr,
          currency
        ),
        badgeBg: "#1D4ED8",
        iconName: "arrow-down",
      },
      {
        key: "withdraw",
        label: "Total Withdraw",
        formattedValue: formatAmountForCurrency(
          summary.totalWithdrawInr,
          currency
        ),
        badgeBg: "#7E22CE",
        iconName: "arrow-up-right",
      },
      {
        key: "commission",
        label: "Total Commission",
        formattedValue: formatAmountForCurrency(
          summary.totalCommissionInr,
          currency
        ),
        badgeBg: "#EC4899",
        iconName: "percent",
      },
    ],
    [
      summary.totalTopupInr,
      summary.totalDepositInr,
      summary.totalWithdrawInr,
      summary.totalCommissionInr,
      currency,
    ]
  );

  const handleGoTopUps = useCallback(() => {
    router.push("/Screens/vendor/topups");
  }, []);

  const handleGoStatement = useCallback(() => {
    router.navigate("/(vendor)/statement");
  }, []);

  const handleGoWithdrawals = useCallback(() => {
    router.push("/Screens/vendor/withdrawals");
  }, []);

  const listData = isInitialLoading ? [] : recentTransactions;

  const keyExtractor = useCallback(
    (txn: (typeof recentTransactions)[number]) => `${txn.sourceKind}-${txn.id}`,
    []
  );

  const renderTransactionItem = useCallback(
    ({ item: txn }: { item: (typeof recentTransactions)[number] }) => (
      <TransactionRowCard transaction={txn} />
    ),
    []
  );

  const listHeader = useMemo(
    () => (
      <>
        <VendorHeaderBar pendingCount={summary.pendingCount} />

        {portalError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{portalError}</Text>
          </View>
        ) : null}

        {isInitialLoading ? (
          <DashboardSkeletonView />
        ) : (
          <>
            <BalanceHeroCard
              totalBalanceInr={summary.totalBalanceInr}
              variant="hero"
            />

            <View style={styles.quickActionsRow}>
              <Pressable style={styles.quickActionCard} onPress={handleGoTopUps}>
                <View
                  style={[styles.quickIconBox, { backgroundColor: "#15803D" }]}
                >
                  <Feather name="arrow-up" size={21} color="#FFFFFF" />
                </View>
                <Text style={styles.quickActionLabel}>Top-up</Text>
              </Pressable>

              <Pressable
                style={styles.quickActionCard}
                onPress={handleGoStatement}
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
                onPress={handleGoWithdrawals}
              >
                <View
                  style={[styles.quickIconBox, { backgroundColor: "#7E22CE" }]}
                >
                  <Feather name="arrow-up-right" size={21} color="#FFFFFF" />
                </View>
                <Text style={styles.quickActionLabel}>withdraw</Text>
              </Pressable>

              <Pressable style={styles.quickActionCard} onPress={openHubModal}>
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
                <MetricCard key={metric.key} item={metric} />
              ))}
            </View>

            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons name="time-outline" size={17} color="#111827" />
                <Text style={styles.sectionTitleText}>Recent Transactions</Text>
              </View>

              <Pressable onPress={handleGoStatement} hitSlop={8}>
                <Text style={styles.viewAllText}>View All</Text>
              </Pressable>
            </View>
          </>
        )}
      </>
    ),
    [
      currentPeriodLabel,
      handleCyclePeriod,
      handleGoStatement,
      handleGoTopUps,
      handleGoWithdrawals,
      isInitialLoading,
      openHubModal,
      overviewMetrics,
      portalError,
      summary.pendingCount,
      summary.totalBalanceInr,
    ]
  );

  const listEmpty = useMemo(
    () =>
      isInitialLoading ? undefined : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            {isSyncingEmpty
              ? "Syncing transactions from backend..."
              : "No recent transactions yet. Tap Top-up to start."}
          </Text>
        </View>
      ),
    [isInitialLoading, isSyncingEmpty]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <FlatList
        data={listData}
        keyExtractor={keyExtractor}
        renderItem={renderTransactionItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
        }
      />

      {showHubModal ? (
        <QuickActionModal visible onClose={closeHubModal} />
      ) : null}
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
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 8,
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

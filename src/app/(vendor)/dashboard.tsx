import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BalanceHeroCard } from "@/components/vendor/BalanceHeroCard";
import { QuickActionModal } from "@/components/vendor/QuickActionModal";
import { TransactionRowCard } from "@/components/vendor/TransactionRowCard";
import { VendorHeaderBar } from "@/components/vendor/VendorHeaderBar";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  formatAmountForCurrency,
  type OverviewPeriod,
  setOverviewPeriod,
  type TransactionType,
} from "@/store/slices/vendorWalletSlice";
import { computeWalletSummary } from "@/utils/walletMetrics";

interface QuickActionOption {
  type: TransactionType;
  label: string;
  color: string;
  iconLib: "feather" | "ionicons";
  iconName: string;
}

const QUICK_ACTIONS: QuickActionOption[] = [
  {
    type: "topup",
    label: "Top-up",
    color: "#15803D",
    iconLib: "feather",
    iconName: "arrow-up",
  },
  {
    type: "deposit",
    label: "Deposit",
    color: "#1D4ED8",
    iconLib: "feather",
    iconName: "arrow-down",
  },
  {
    type: "withdraw",
    label: "withdraw",
    color: "#7E22CE",
    iconLib: "feather",
    iconName: "arrow-up-right",
  },
  {
    type: "transfer",
    label: "Transfer",
    color: "#EA580C",
    iconLib: "ionicons",
    iconName: "swap-horizontal",
  },
];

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
  const dispatch = useAppDispatch();
  const { currency, period, transactions } = useAppSelector(
    (state) => state.vendorWallet
  );

  const [activeQuickAction, setActiveQuickAction] =
    useState<TransactionType | null>(null);

  const summary = computeWalletSummary(transactions, period);
  const currentPeriodLabel =
    PERIOD_OPTIONS.find((item) => item.key === period)?.label ?? "This Month";

  const handleCyclePeriod = () => {
    const idx = PERIOD_OPTIONS.findIndex((item) => item.key === period);
    const next = PERIOD_OPTIONS[(idx + 1) % PERIOD_OPTIONS.length];
    dispatch(setOverviewPeriod(next.key));
  };

  const overviewMetrics = [
    {
      key: "topup",
      label: "Total top up",
      amountUsd: summary.totalTopupUsd,
      badgeBg: "#15803D",
      icon: <Feather name="arrow-up" size={12} color="#FFFFFF" />,
    },
    {
      key: "deposit",
      label: "Total Deposit",
      amountUsd: summary.totalDepositUsd,
      badgeBg: "#1D4ED8",
      icon: <Feather name="arrow-down" size={12} color="#FFFFFF" />,
    },
    {
      key: "withdraw",
      label: "Total Withdraw",
      amountUsd: summary.totalWithdrawUsd,
      badgeBg: "#7E22CE",
      icon: <Feather name="arrow-up-right" size={12} color="#FFFFFF" />,
    },
    {
      key: "commission",
      label: "Total Commission",
      amountUsd: summary.totalCommissionUsd,
      badgeBg: "#EC4899",
      icon: <MaterialCommunityIcons name="percent" size={11} color="#FFFFFF" />,
    },
  ];

  const recentTransactions = transactions.slice(0, 4);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <VendorHeaderBar pendingCount={summary.pendingCount} />

        <BalanceHeroCard
          totalBalanceUsd={summary.totalBalanceUsd}
          variant="hero"
        />

        {/* 4 Quick Actions matching Screenshot 1 */}
        <View style={styles.quickActionsRow}>
          {QUICK_ACTIONS.map((action) => (
            <Pressable
              key={action.type}
              style={styles.quickActionCard}
              onPress={() => setActiveQuickAction(action.type)}
            >
              <View
                style={[styles.quickIconBox, { backgroundColor: action.color }]}
              >
                {action.iconLib === "ionicons" ? (
                  <Ionicons
                    name={action.iconName as "swap-horizontal"}
                    size={21}
                    color="#FFFFFF"
                  />
                ) : (
                  <Feather
                    name={action.iconName as "arrow-up"}
                    size={21}
                    color="#FFFFFF"
                  />
                )}
              </View>
              <Text style={styles.quickActionLabel}>{action.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Live Overview Header + Period Selector */}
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

        {/* 2x2 Overview Metrics Grid */}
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
                {formatAmountForCurrency(metric.amountUsd, currency)}
              </Text>
            </View>
          ))}
        </View>

        {/* Recent Transactions */}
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

        {recentTransactions.map((txn) => (
          <TransactionRowCard key={txn.id} transaction={txn} />
        ))}
      </ScrollView>

      <QuickActionModal
        actionType={activeQuickAction}
        onClose={() => setActiveQuickAction(null)}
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
  quickActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 20,
  },
  quickActionCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#F1F5F9",
    gap: 8,
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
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
});

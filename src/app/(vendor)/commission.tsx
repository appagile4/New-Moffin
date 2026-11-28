import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useMemo } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BalanceHeroCard } from "@/components/vendor/BalanceHeroCard";
import { VendorHeaderBar } from "@/components/vendor/VendorHeaderBar";
import { VendorTransactionsExplorer } from "@/components/vendor/VendorTransactionsExplorer";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchDashboardBundleThunk } from "@/store/slices/vendorPortalSlice";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import {
  buildUnifiedVendorTransactions,
  computeWalletSummaryFromBackend,
} from "@/utils/walletMetrics";

export default function VendorCommissionScreen() {
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const {
    wallet,
    overviewStats,
    topUps,
    incomingPayments,
    withdrawals,
    tierProgress,
    isLoadingDashboard,
  } = useAppSelector((state) => state.vendorPortal);

  const summary = useMemo(() => {
    const unified = buildUnifiedVendorTransactions({
      topUps,
      incomingPayments,
      withdrawals,
    });
    return computeWalletSummaryFromBackend({
      wallet,
      overviewStats,
      unifiedTransactions: unified,
    });
  }, [wallet, overviewStats, topUps, incomingPayments, withdrawals]);

  const progressPct = Math.min(
    100,
    Math.max(0, tierProgress?.progressPercentage ?? 0)
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoadingDashboard}
            onRefresh={() => {
              if (token) void dispatch(fetchDashboardBundleThunk());
            }}
          />
        }
      >
        <VendorHeaderBar pendingCount={summary.pendingCount} />
        <BalanceHeroCard
          totalBalanceInr={summary.totalBalanceInr}
          variant="compact"
        />

        <Pressable
          style={styles.tierSummaryCard}
          onPress={() => router.push("/vendor/tiers")}
        >
          <View style={styles.tierTopRow}>
            <View>
              <Text style={styles.tierOverline}>
                {tierProgress?.monthLabel || "Current Month"} •{" "}
                {tierProgress?.commissionMode === "MANUAL"
                  ? "Manual Override"
                  : "Auto Tier"}
              </Text>
              <Text style={styles.tierTitle}>
                {tierProgress?.currentTierName || "Bronze V"} (
                {tierProgress?.effectiveCommissionRate ?? 1}%)
              </Text>
            </View>
            <View style={styles.tierActionChip}>
              <Text style={styles.tierActionText}>All 31 Tiers</Text>
              <Ionicons name="chevron-forward" size={13} color="#2621F3" />
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[styles.progressFill, { width: `${progressPct}%` }]}
            />
          </View>

          <View style={styles.tierBottomRow}>
            <Text style={styles.tierMeta}>
              Commission Bal:{" "}
              {formatAmountForCurrency(summary.commissionBalanceInr, currency)}
            </Text>
            <Text style={styles.tierMeta}>
              {tierProgress?.nextTierName
                ? `${progressPct.toFixed(0)}% to ${tierProgress.nextTierName}`
                : "Top Tier Unlocked"}
            </Text>
          </View>
        </Pressable>

        <VendorTransactionsExplorer
          initialCategory="topup"
          allowApprovalOnPending={false}
        />
      </ScrollView>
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
  tierSummaryCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    marginBottom: 16,
  },
  tierTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  tierOverline: {
    fontSize: 11,
    fontWeight: "600",
    color: "#6B7280",
  },
  tierTitle: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#111827",
    marginTop: 1,
  },
  tierActionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tierActionText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#2621F3",
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: "#E5E7EB",
    overflow: "hidden",
    marginBottom: 8,
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#2621F3",
    borderRadius: 999,
  },
  tierBottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  tierMeta: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#4B5563",
  },
});

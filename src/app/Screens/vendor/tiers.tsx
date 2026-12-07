import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { MetricsAndListSkeleton } from "@/components/vendor/VendorSkeletons";
import { VendorSubScreenHeader } from "@/components/vendor/VendorSubScreenHeader";
import type {
  TierMovementItem,
  VendorMonthlyHistoryItem,
  VendorTierItem,
} from "@/services/vendorPortalApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchTiersBundleThunk } from "@/store/slices/vendorPortalSlice";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import { getBottomSafePadding } from "@/utils/layout";
import { formatDateTimeLabel } from "@/utils/walletMetrics";

type TierListEntry =
  | {
      kind: "tier";
      id: string;
      tier: VendorTierItem;
    }
  | {
      kind: "history";
      id: string;
      item: VendorMonthlyHistoryItem;
    }
  | {
      kind: "movement";
      id: string;
      item: TierMovementItem;
    };

export default function VendorTiersScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const { tiers, tierProgress, monthlyHistory, tierMovements, isLoadingTiers } =
    useAppSelector((state) => state.vendorPortal);

  const [refreshing, setRefreshing] = useState(false);
  const [section, setSection] = useState<"tiers" | "history" | "movements">(
    "tiers"
  );

  useEffect(() => {
    if (token) {
      void dispatch(fetchTiersBundleThunk());
    }
  }, [dispatch, token]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await dispatch(fetchTiersBundleThunk());
    setRefreshing(false);
  }, [dispatch]);

  const pct = Math.min(
    100,
    Math.max(0, tierProgress?.progressPercentage ?? 0)
  );

  const isInitialLoading = isLoadingTiers && tiers.length === 0;

  const listData = useMemo<TierListEntry[]>(() => {
    if (isInitialLoading) return [];
    if (section === "tiers") {
      return tiers.map((tier) => ({
        kind: "tier",
        id: `tier-${tier.id}`,
        tier,
      }));
    }
    if (section === "history") {
      return monthlyHistory.map((item) => ({
        kind: "history",
        id: `hist-${item.id}`,
        item,
      }));
    }
    return tierMovements.map((item) => ({
      kind: "movement",
      id: `mv-${item.id}`,
      item,
    }));
  }, [isInitialLoading, monthlyHistory, section, tierMovements, tiers]);

  const keyExtractor = useCallback((entry: TierListEntry) => entry.id, []);

  const contentContainerStyle = useMemo(
    () => [styles.scrollContent, { paddingBottom: getBottomSafePadding(insets) }],
    [insets]
  );

  const renderTierEntry = useCallback(
    ({ item: entry }: { item: TierListEntry }) => {
      if (entry.kind === "tier") {
        const tier = entry.tier;
        const isCurrent = tierProgress?.currentTierName === tier.displayName;
        return (
          <View
            style={[styles.itemCard, isCurrent ? styles.currentTierCard : null]}
          >
            <View style={styles.itemRowTop}>
              <Text style={styles.itemTitle}>
                #{tier.orderPriority} {tier.displayName}
              </Text>
              <Text style={styles.rateText}>{tier.commissionRate}%</Text>
            </View>
            <Text style={styles.itemMeta}>
              {tier.divisionGroup} • Range:{" "}
              {formatAmountForCurrency(tier.minTopUp, currency, {
                maximumFractionDigits: 0,
              })}{" "}
              –{" "}
              {formatAmountForCurrency(tier.maxTopUp, currency, {
                maximumFractionDigits: 0,
              })}
            </Text>
          </View>
        );
      }

      if (entry.kind === "history") {
        const m = entry.item;
        return (
          <View style={styles.itemCard}>
            <View style={styles.itemRowTop}>
              <Text style={styles.itemTitle}>
                {m.monthLabel || `${m.year}-${m.month}`}
              </Text>
              <Text style={styles.rateText}>
                {m.currentTierDisplayName} ({m.effectiveCommissionRate}%)
              </Text>
            </View>
            <Text style={styles.itemMeta}>
              Top-Up Volume:{" "}
              {formatAmountForCurrency(m.totalTopUp, currency, {
                maximumFractionDigits: 0,
              })}{" "}
              • {m.isClosed ? "Closed Cycle" : "Active Month"}
            </Text>
          </View>
        );
      }

      const mv = entry.item;
      return (
        <View style={styles.itemCard}>
          <View style={styles.itemRowTop}>
            <Text style={styles.itemTitle}>
              {mv.previousTierName} → {mv.newTierName}
            </Text>
            <Text style={styles.rateText}>
              {mv.previousCommission}% → {mv.newCommission}%
            </Text>
          </View>
          <Text style={styles.itemMeta}>
            {mv.reason} • {formatDateTimeLabel(mv.changedAt)}
          </Text>
        </View>
      );
    },
    [currency, tierProgress?.currentTierName]
  );

  const listHeader = useMemo(
    () => (
      <>
        <VendorSubScreenHeader
          title="Tiers & Commission"
          subtitle="31 division levels & monthly reset cycle"
        />

        {!isInitialLoading ? (
          <>
            <View style={styles.heroCard}>
              <Text style={styles.heroOverline}>
                {tierProgress?.monthLabel || "Current Month"} •{" "}
                {tierProgress?.commissionMode === "MANUAL"
                  ? "MANUAL COMMISSION"
                  : "AUTO TIER ENGINE"}
              </Text>
              <Text style={styles.heroTitle}>
                {tierProgress?.currentTierName || "Bronze V"} —{" "}
                {tierProgress?.effectiveCommissionRate ?? 1}%
              </Text>

              {tierProgress?.manualCommissionReason ? (
                <Text style={styles.manualNote}>
                  Override: {tierProgress.manualCommissionReason}
                </Text>
              ) : null}

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }]} />
              </View>

              <View style={styles.heroFooter}>
                <Text style={styles.heroMeta}>
                  Monthly Top-up:{" "}
                  {formatAmountForCurrency(
                    tierProgress?.totalMonthlyTopUp ?? 0,
                    currency,
                    { maximumFractionDigits: 0 }
                  )}
                </Text>
                <Text style={styles.heroMeta}>
                  {tierProgress?.nextTierName
                    ? `${formatAmountForCurrency(
                        tierProgress.amountToNextTier ?? 0,
                        currency,
                        { maximumFractionDigits: 0 }
                      )} to ${tierProgress.nextTierName}`
                    : "Max Tier Reached"}
                </Text>
              </View>
            </View>

            {/* Lifetime Silver V Withdrawal Eligibility Snapshot */}
            <View style={styles.silverMilestoneCard}>
              <View style={styles.itemRowTop}>
                <Text style={styles.itemTitle}>
                  Withdrawal Unlock Milestone (Silver V)
                </Text>
                <Text
                  style={[
                    styles.silverMilestoneBadge,
                    tierProgress?.isWithdrawalEligible
                      ? { backgroundColor: "#DCFCE7", color: "#15803D" }
                      : { backgroundColor: "#FEF3C7", color: "#B45309" },
                  ]}
                >
                  {Math.min(2, tierProgress?.silverVAchievementCount ?? 0)}/2
                  Lifetime
                </Text>
              </View>
              <Text style={styles.itemMeta}>
                {tierProgress?.isWithdrawalEligible
                  ? `Your withdrawal eligibility is unlocked. Minimum withdrawal amount is ${formatAmountForCurrency(25000, currency, { maximumFractionDigits: 0 })}, subject to available wallet balance.`
                  : (tierProgress?.silverVAchievementCount ?? 0) === 1
                    ? "Complete one more Silver V Tier achievement to unlock withdrawals."
                    : `Achieve Silver V Tier at least 2 times in any month/year to permanently unlock withdrawals (min ${formatAmountForCurrency(25000, currency, { maximumFractionDigits: 0 })}).`}
              </Text>
            </View>

            <View style={styles.tabRow}>
              {[
                { key: "tiers" as const, label: `All Tiers (${tiers.length})` },
                { key: "history" as const, label: "Monthly" },
                { key: "movements" as const, label: "Promotions" },
              ].map((tab) => (
                <Pressable
                  key={tab.key}
                  style={[
                    styles.tabBtn,
                    section === tab.key ? styles.tabBtnActive : null,
                  ]}
                  onPress={() => setSection(tab.key)}
                >
                  <Text
                    style={[
                      styles.tabText,
                      section === tab.key ? styles.tabTextActive : null,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </>
    ),
    [currency, isInitialLoading, pct, section, tierProgress, tiers.length]
  );

  const listEmpty = useMemo(
    () =>
      isInitialLoading ? (
        <MetricsAndListSkeleton count={5} />
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            {section === "movements"
              ? "No tier transitions recorded yet."
              : section === "history"
                ? "No monthly tier history available yet."
                : "No tier records available."}
          </Text>
        </View>
      ),
    [isInitialLoading, section]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <FlatList
        data={listData}
        keyExtractor={keyExtractor}
        renderItem={renderTierEntry}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F9FAFB" },
  scrollContent: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 32 },
  heroCard: {
    backgroundColor: "#2621F3",
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  heroOverline: { fontSize: 11, fontWeight: "700", color: "#DBEAFE" },
  heroTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: "#FFFFFF",
    marginTop: 4,
    marginBottom: 10,
  },
  manualNote: {
    fontSize: 11.5,
    color: "#FEF08A",
    marginBottom: 8,
    fontWeight: "600",
  },
  progressTrack: {
    height: 8,
    backgroundColor: "rgba(255,255,255,0.28)",
    borderRadius: 999,
    overflow: "hidden",
    marginBottom: 8,
  },
  progressFill: { height: "100%", backgroundColor: "#22D3EE", borderRadius: 999 },
  heroFooter: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  heroMeta: { fontSize: 11.5, color: "#E0E7FF", fontWeight: "600" },
  silverMilestoneCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 13,
    marginBottom: 12,
  },
  silverMilestoneBadge: {
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
  },
  tabRow: {
    flexDirection: "row",
    backgroundColor: "#E5E7EB",
    borderRadius: 10,
    padding: 3,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  tabBtnActive: { backgroundColor: "#FFFFFF" },
  tabText: { fontSize: 12, fontWeight: "600", color: "#4B5563" },
  tabTextActive: { color: "#111827", fontWeight: "700" },
  itemCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 13,
    marginBottom: 9,
  },
  currentTierCard: {
    borderColor: "#2621F3",
    backgroundColor: "#EEF2FF",
  },
  itemRowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 3,
  },
  itemTitle: { fontSize: 14, fontWeight: "700", color: "#111827" },
  rateText: { fontSize: 13.5, fontWeight: "800", color: "#2621F3" },
  itemMeta: { fontSize: 12, color: "#6B7280" },
  emptyBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 24,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    alignItems: "center",
  },
  emptyText: { fontSize: 13, color: "#6B7280" },
});

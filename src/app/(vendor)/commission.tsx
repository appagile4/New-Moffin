import { VendorHeaderBar } from "@/components/vendor/VendorHeaderBar";
import { MetricsAndListSkeleton } from "@/components/vendor/VendorSkeletons";
import { getBottomSafePadding } from "@/utils/layout";
import type {
  CommissionFilterType,
  CommissionTimeframe,
  CommissionTransactionItem,
} from "@/services/vendorPortalApi";
import {
  subscribeVendorRealtime,
} from "@/services/socketClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  fetchCommissionTransactionsThunk,
  fetchDashboardBundleThunk,
} from "@/store/slices/vendorPortalSlice";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import {
  buildUnifiedVendorTransactions,
  computeWalletSummaryFromBackend,
  formatDateTimeLabel,
} from "@/utils/walletMetrics";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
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

const PAGE_SIZE = 10;

const PERIOD_CHIPS: { key: CommissionTimeframe; label: string }[] = [
  { key: "all", label: "All Time" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "last_month", label: "Last Month" },
  { key: "year", label: "This Year" },
];

const TYPE_TABS: { key: CommissionFilterType; label: string }[] = [
  { key: "all", label: "All" },
  { key: "earned", label: "Earned" },
  { key: "withdrawn", label: "Withdrawn" },
];

const MONTH_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "All Months" },
  { value: 1, label: "Jan" },
  { value: 2, label: "Feb" },
  { value: 3, label: "Mar" },
  { value: 4, label: "Apr" },
  { value: 5, label: "May" },
  { value: 6, label: "Jun" },
  { value: 7, label: "Jul" },
  { value: 8, label: "Aug" },
  { value: 9, label: "Sep" },
  { value: 10, label: "Oct" },
  { value: 11, label: "Nov" },
  { value: 12, label: "Dec" },
];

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
    isLoadingDashboard,
    commissionTransactions,
    commissionSummary,
    commissionPagination,
    isLoadingCommission,
    isLoadingMoreCommission,
    commissionError,
  } = useAppSelector((state) => state.vendorPortal);

  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(
    () => [currentYear, currentYear - 1, currentYear - 2, currentYear - 3],
    [currentYear],
  );

  const [typeFilter, setTypeFilter] = useState<CommissionFilterType>("all");
  const [timeframe, setTimeframe] = useState<CommissionTimeframe>("all");
  const [customMonth, setCustomMonth] = useState<number | null>(null);
  const [customYear, setCustomYear] = useState<number | null>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [draftYear, setDraftYear] = useState<number>(currentYear);
  const [draftMonth, setDraftMonth] = useState<number | null>(null);

  const buildFilterQuery = useCallback(
    (page: number, append = false) => ({
      page,
      limit: PAGE_SIZE,
      type: typeFilter,
      ...(customYear
        ? { year: customYear, month: customMonth }
        : { timeframe }),
      append,
    }),
    [typeFilter, customYear, customMonth, timeframe],
  );

  useEffect(() => {
    if (token) {
      void dispatch(
        fetchCommissionTransactionsThunk(buildFilterQuery(1, false)),
      );
    }
  }, [dispatch, token, buildFilterQuery]);

  const loadedCountRef = useRef(commissionTransactions.length);
  useEffect(() => {
    loadedCountRef.current = commissionTransactions.length;
  }, [commissionTransactions.length]);

  useEffect(() => {
    if (!token) return;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeVendorRealtime(
      [
        "wallet:updated",
        "client_payment:updated",
        "withdrawal:updated",
        "tier:updated",
      ],
      () => {
        if (timerId) clearTimeout(timerId);
        timerId = setTimeout(() => {
          timerId = null;
          void dispatch(
            fetchCommissionTransactionsThunk({
              ...buildFilterQuery(1, false),
              limit: Math.max(PAGE_SIZE, loadedCountRef.current),
              silent: true,
            }),
          );
        }, 240);
      },
    );
    return () => {
      if (timerId) clearTimeout(timerId);
      unsubscribe();
    };
  }, [dispatch, token, buildFilterQuery]);

  const handleRefresh = () => {
    if (!token) return;
    void dispatch(fetchDashboardBundleThunk());
    void dispatch(fetchCommissionTransactionsThunk(buildFilterQuery(1, false)));
  };

  const handleLoadMore = useCallback(() => {
    if (
      !token ||
      isLoadingCommission ||
      isLoadingMoreCommission ||
      !commissionPagination.hasMore
    ) {
      return;
    }
    const nextPage = (commissionPagination.page || 1) + 1;
    void dispatch(
      fetchCommissionTransactionsThunk(buildFilterQuery(nextPage, true)),
    );
  }, [
    token,
    isLoadingCommission,
    isLoadingMoreCommission,
    commissionPagination.hasMore,
    commissionPagination.page,
    dispatch,
    buildFilterQuery,
  ]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    const nearBottom =
      layoutMeasurement.height + contentOffset.y >= contentSize.height - 64;
    if (nearBottom) {
      handleLoadMore();
    }
  };

  const openCustomPicker = () => {
    setDraftYear(customYear ?? currentYear);
    setDraftMonth(customMonth);
    setPickerOpen(true);
  };

  const applyCustomPicker = () => {
    setCustomYear(draftYear);
    setCustomMonth(draftMonth);
    setPickerOpen(false);
  };

  const clearCustomPicker = () => {
    setCustomYear(null);
    setCustomMonth(null);
    setTimeframe("all");
    setPickerOpen(false);
  };

  const customChipLabel = customYear
    ? customMonth
      ? `${MONTH_OPTIONS.find((m) => m.value === customMonth)?.label ?? customMonth} ${customYear}`
      : `Year ${customYear}`
    : "Month / Year";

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

  const insets = useSafeAreaInsets();

  const renderCommissionRow = (item: CommissionTransactionItem) => {
    const isEarned = item.kind === "earned";
    const title = isEarned
      ? item.clientName || `Order ${item.referenceId}`
      : item.withdrawalDestination || "Commission Payout";
    const metaParts = [
      item.referenceId || item.transactionNumber,
      isEarned && item.commissionPercentage != null
        ? `${item.commissionPercentage}%${item.tierName ? ` (${item.tierName})` : ""}`
        : null,
      item.externalUtr ? `UTR: ${item.externalUtr}` : null,
    ].filter(Boolean);

    return (
      <View key={item.id} style={styles.txnCard}>
        <View
          style={[
            styles.txnStripe,
            { backgroundColor: isEarned ? "#16A34A" : "#7E22CE" },
          ]}
        />
        <View style={styles.txnBody}>
          <View
            style={[
              styles.txnIconCircle,
              { backgroundColor: isEarned ? "#ECFDF5" : "#F3E8FF" },
            ]}
          >
            <Ionicons
              name={isEarned ? "trending-up" : "cash-outline"}
              size={18}
              color={isEarned ? "#15803D" : "#7E22CE"}
            />
          </View>

          <View style={styles.txnMetaCol}>
            <Text style={styles.txnTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.txnSub} numberOfLines={1}>
              {metaParts.join(" • ")}
            </Text>
            {isEarned && item.orderAmount != null ? (
              <Text style={styles.txnOrderLine} numberOfLines={1}>
                Order: {formatAmountForCurrency(item.orderAmount, currency)}
              </Text>
            ) : item.description ? (
              <Text style={styles.txnOrderLine} numberOfLines={1}>
                {item.description}
              </Text>
            ) : null}
          </View>

          <View style={styles.txnAmountCol}>
            <Text
              style={[
                styles.txnAmount,
                { color: isEarned ? "#15803D" : "#7E22CE" },
              ]}
            >
              {isEarned ? "+ " : "- "}
              {formatAmountForCurrency(item.amount, currency)}
            </Text>
            <Text style={styles.txnDate} numberOfLines={1}>
              {formatDateTimeLabel(item.createdAt)}
            </Text>
            <Text style={styles.txnBalText} numberOfLines={1}>
              Bal: {formatAmountForCurrency(item.balanceAfter, currency)}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: getBottomSafePadding(insets) },
        ]}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={160}
        refreshControl={
          <RefreshControl
            refreshing={
              isLoadingDashboard ||
              (isLoadingCommission && !isLoadingMoreCommission)
            }
            onRefresh={handleRefresh}
          />
        }
      >
        <VendorHeaderBar pendingCount={summary.pendingCount} />

        {/* <Pressable
          style={styles.tierSummaryCard}
          onPress={() => router.push("/Screens/vendor/tiers")}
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
            <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
          </View>

          <View style={styles.tierBottomRow}>
            <Text style={styles.tierMeta}>
              Commission Bal:{" "}
              {formatAmountForCurrency(
                commissionSummary?.commissionBalance ??
                  summary.commissionBalanceInr,
                currency,
              )}
            </Text>
            <Text style={styles.tierMeta}>
              {tierProgress?.nextTierName
                ? `${progressPct.toFixed(0)}% to ${tierProgress.nextTierName}`
                : "Top Tier Unlocked"}
            </Text>
          </View>
        </Pressable> */}

        {/* Commission Transactions Header + Filters */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Commission Transactions</Text>
            <Text style={styles.sectionSubtitle}>
              {commissionPagination.total} total{" "}
              {commissionPagination.total === 1 ? "entry" : "entries"}
            </Text>
          </View>
          <Pressable
            style={styles.withdrawLinkChip}
            onPress={() => router.push("/Screens/vendor/withdrawals")}
          >
            <Text style={styles.withdrawLinkText}>Withdraw</Text>
            <Ionicons
              name="arrow-up-right-box-outline"
              size={12}
              color="#2621F3"
            />
          </Pressable>
        </View>

        {/* Earned vs Withdrawn Summary for Active Filter */}
        <View style={styles.summaryStrip}>
          <View style={styles.summaryStat}>
            <Text style={styles.summaryLabel}>Period Earned</Text>
            <Text style={[styles.summaryValue, { color: "#15803D" }]}>
              +{" "}
              {formatAmountForCurrency(
                commissionSummary?.periodEarned ?? 0,
                currency,
              )}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryStat}>
            <Text style={styles.summaryLabel}>Period Withdrawn</Text>
            <Text style={[styles.summaryValue, { color: "#7E22CE" }]}>
              -{" "}
              {formatAmountForCurrency(
                commissionSummary?.periodWithdrawn ?? 0,
                currency,
              )}
            </Text>
          </View>
        </View>

        {/* Timeframe + Specific Month/Year Filter Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.periodStrip}
        >
          {PERIOD_CHIPS.map((chip) => {
            const active = !customYear && timeframe === chip.key;
            return (
              <Pressable
                key={chip.key}
                style={[
                  styles.periodChip,
                  active ? styles.periodChipActive : null,
                ]}
                onPress={() => {
                  setCustomYear(null);
                  setCustomMonth(null);
                  setTimeframe(chip.key);
                }}
              >
                <Text
                  style={[
                    styles.periodChipText,
                    active ? styles.periodChipTextActive : null,
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            style={[
              styles.periodChip,
              styles.customDateChip,
              customYear ? styles.periodChipActive : null,
            ]}
            onPress={openCustomPicker}
          >
            <Ionicons
              name="calendar-outline"
              size={13}
              color={customYear ? "#FFFFFF" : "#374151"}
            />
            <Text
              style={[
                styles.periodChipText,
                customYear ? styles.periodChipTextActive : null,
              ]}
            >
              {customChipLabel}
            </Text>
          </Pressable>
        </ScrollView>

        {/* Entry Type Segmented Control */}
        <View style={styles.typeSegmentRow}>
          {TYPE_TABS.map((tab) => {
            const active = typeFilter === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={[styles.typeTab, active ? styles.typeTabActive : null]}
                onPress={() => setTypeFilter(tab.key)}
              >
                <Text
                  style={[
                    styles.typeTabText,
                    active ? styles.typeTabTextActive : null,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {commissionError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{commissionError}</Text>
          </View>
        ) : null}

        {isLoadingCommission && commissionTransactions.length === 0 ? (
          <MetricsAndListSkeleton count={4} />
        ) : commissionTransactions.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="receipt-outline" size={26} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No commission transactions</Text>
            <Text style={styles.emptySub}>
              No commission credits or payouts match the selected period.
            </Text>
          </View>
        ) : (
          <>
            {commissionTransactions.map(renderCommissionRow)}

            {/* Bottom Pagination Footer with ActivityIndicator */}
            <View style={styles.paginationFooter}>
              <Text style={styles.paginationMeta}>
                Showing {commissionTransactions.length} of{" "}
                {commissionPagination.total}
              </Text>

              {isLoadingMoreCommission ? (
                <View style={styles.loadingMoreRow}>
                  <ActivityIndicator size="small" color="#2621F3" />
                  <Text style={styles.loadingMoreText}>Loading next 10...</Text>
                </View>
              ) : commissionPagination.hasMore ? (
                <Pressable style={styles.loadMoreBtn} onPress={handleLoadMore}>
                  <Text style={styles.loadMoreBtnText}>Load More 10</Text>
                  <Ionicons name="chevron-down" size={14} color="#2621F3" />
                </Pressable>
              ) : (
                <Text style={styles.endOfListText}>
                  All transactions loaded
                </Text>
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* Specific Month / Year Filter Modal */}
      <Modal
        visible={pickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <View
            style={[
              styles.sheetCard,
              { paddingBottom: getBottomSafePadding(insets, 48) },
            ]}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Filter by Month & Year</Text>
              <Pressable
                onPress={() => setPickerOpen(false)}
                style={styles.closeBtn}
                hitSlop={8}
              >
                <Ionicons name="close" size={19} color="#4B5563" />
              </Pressable>
            </View>

            <Text style={styles.pickerLabel}>Select Year</Text>
            <View style={styles.yearGrid}>
              {yearOptions.map((y) => {
                const active = draftYear === y;
                return (
                  <Pressable
                    key={y}
                    style={[
                      styles.gridChip,
                      active ? styles.gridChipActive : null,
                    ]}
                    onPress={() => setDraftYear(y)}
                  >
                    <Text
                      style={[
                        styles.gridChipText,
                        active ? styles.gridChipTextActive : null,
                      ]}
                    >
                      {y}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.pickerLabel}>
              Select Month (or All Months for Full Year)
            </Text>
            <View style={styles.monthGrid}>
              {MONTH_OPTIONS.map((m) => {
                const active = draftMonth === m.value;
                return (
                  <Pressable
                    key={String(m.value ?? "all")}
                    style={[
                      styles.monthChip,
                      m.value === null ? { width: "100%" } : null,
                      active ? styles.gridChipActive : null,
                    ]}
                    onPress={() => setDraftMonth(m.value)}
                  >
                    <Text
                      style={[
                        styles.gridChipText,
                        active ? styles.gridChipTextActive : null,
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.sheetActions}>
              <Pressable style={styles.resetBtn} onPress={clearCustomPicker}>
                <Text style={styles.resetBtnText}>Reset</Text>
              </Pressable>
              <Pressable style={styles.applyBtn} onPress={applyCustomPicker}>
                <Text style={styles.applyBtnText}>Apply Filter</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
    paddingBottom: 28,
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
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#111827",
  },
  sectionSubtitle: {
    fontSize: 11.5,
    color: "#6B7280",
    marginTop: 1,
  },
  withdrawLinkChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  withdrawLinkText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2621F3",
  },
  summaryStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    paddingVertical: 11,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  summaryStat: {
    flex: 1,
  },
  summaryDivider: {
    width: 1,
    height: 28,
    backgroundColor: "#E5E7EB",
    marginHorizontal: 12,
  },
  summaryLabel: {
    fontSize: 11,
    color: "#6B7280",
    fontWeight: "600",
  },
  summaryValue: {
    fontSize: 14.5,
    fontWeight: "800",
    marginTop: 2,
  },
  periodStrip: {
    gap: 8,
    paddingBottom: 10,
  },
  periodChip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  customDateChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  periodChipActive: {
    backgroundColor: "#111827",
    borderColor: "#111827",
  },
  periodChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
  },
  periodChipTextActive: {
    color: "#FFFFFF",
  },
  typeSegmentRow: {
    flexDirection: "row",
    backgroundColor: "#F1F5F9",
    borderRadius: 10,
    padding: 3,
    gap: 4,
    marginBottom: 12,
  },
  typeTab: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 7,
    alignItems: "center",
  },
  typeTabActive: {
    backgroundColor: "#FFFFFF",
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  typeTabText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#6B7280",
  },
  typeTabTextActive: {
    color: "#111827",
    fontWeight: "700",
  },
  errorBanner: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  errorText: {
    fontSize: 12,
    color: "#B91C1C",
  },
  loadingBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#F1F5F9",
    paddingVertical: 28,
    alignItems: "center",
    gap: 8,
  },
  loadingText: {
    fontSize: 12.5,
    color: "#6B7280",
    fontWeight: "500",
  },
  emptyBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#F1F5F9",
    paddingVertical: 28,
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 5,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
  },
  emptySub: {
    fontSize: 12,
    color: "#6B7280",
    textAlign: "center",
  },
  txnCard: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#F1F5F9",
    marginBottom: 10,
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  txnStripe: {
    width: 4,
  },
  txnBody: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 10,
  },
  txnIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  txnMetaCol: {
    flex: 1,
    minWidth: 80,
  },
  txnTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#111827",
  },
  txnSub: {
    fontSize: 11.5,
    color: "#6B7280",
    marginTop: 2,
  },
  txnOrderLine: {
    fontSize: 11,
    color: "#4B5563",
    marginTop: 2,
  },
  txnAmountCol: {
    alignItems: "flex-end",
  },
  txnAmount: {
    fontSize: 13.5,
    fontWeight: "800",
  },
  txnDate: {
    fontSize: 10.5,
    color: "#9CA3AF",
    marginTop: 2,
  },
  txnBalText: {
    fontSize: 10.5,
    fontWeight: "600",
    color: "#6B7280",
    marginTop: 1,
  },
  paginationFooter: {
    alignItems: "center",
    paddingTop: 8,
    paddingBottom: 12,
    gap: 8,
  },
  paginationMeta: {
    fontSize: 11.5,
    color: "#6B7280",
    fontWeight: "500",
  },
  loadingMoreRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
  },
  loadingMoreText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#2621F3",
  },
  loadMoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#EEF2FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  loadMoreBtnText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#2621F3",
  },
  endOfListText: {
    fontSize: 11.5,
    color: "#9CA3AF",
    fontWeight: "500",
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheetCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D1D5DB",
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 16.5,
    fontWeight: "800",
    color: "#111827",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  pickerLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    marginBottom: 8,
  },
  yearGrid: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 16,
  },
  monthGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 18,
  },
  gridChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#F9FAFB",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  monthChip: {
    width: "23%",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#F9FAFB",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  gridChipActive: {
    backgroundColor: "#2621F3",
    borderColor: "#2621F3",
  },
  gridChipText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#374151",
  },
  gridChipTextActive: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  sheetActions: {
    flexDirection: "row",
    gap: 10,
  },
  resetBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    paddingVertical: 13,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
  },
  resetBtnText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#374151",
  },
  applyBtn: {
    flex: 2,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    backgroundColor: "#2621F3",
  },
  applyBtnText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});

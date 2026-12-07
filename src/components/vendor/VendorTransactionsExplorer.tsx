import { Feather, Ionicons } from "@expo/vector-icons";
import React, { memo, useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CardListSkeleton } from "@/components/vendor/VendorSkeletons";
import { TransactionRowCard } from "@/components/vendor/TransactionRowCard";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { selectUnifiedVendorTransactions } from "@/store/selectors/vendorSelectors";
import {
  approveIncomingPaymentThunk,
  approveWithdrawalThunk,
  fetchIncomingPaymentsThunk,
  fetchTopUpsBundleThunk,
  fetchWithdrawalsBundleThunk,
  rejectIncomingPaymentThunk,
  rejectWithdrawalThunk,
} from "@/store/slices/vendorPortalSlice";
import type {
  TransactionStatus,
  VendorTransaction,
} from "@/store/slices/vendorWalletSlice";
import { confirmPlatformAction, showPlatformAlert } from "@/utils/platformAlert";

export type LedgerTabCategory = "topup" | "deposit" | "withdraw";
type StatusFilter = "all" | TransactionStatus;

interface VendorTransactionsExplorerProps {
  initialCategory?: LedgerTabCategory;
  allowApprovalOnPending?: boolean;
}

interface CategoryTabOption {
  key: LedgerTabCategory;
  label: string;
  sectionTitle: string;
  badgeColor: string;
  iconName: "arrow-up" | "arrow-down" | "arrow-up-right";
}

const CATEGORY_TABS: CategoryTabOption[] = [
  {
    key: "topup",
    label: "Top-up",
    sectionTitle: "Top-up Transaction",
    badgeColor: "#15803D",
    iconName: "arrow-up",
  },
  {
    key: "deposit",
    label: "Deposit",
    sectionTitle: "Deposit Transaction",
    badgeColor: "#1D4ED8",
    iconName: "arrow-down",
  },
  {
    key: "withdraw",
    label: "Withdraw",
    sectionTitle: "Withdraw Transaction",
    badgeColor: "#7E22CE",
    iconName: "arrow-up-right",
  },
];

const STATUS_FILTER_ORDER: StatusFilter[] = [
  "all",
  "approved",
  "pending",
  "rejected",
];

export const VendorTransactionsExplorer: React.FC<
  VendorTransactionsExplorerProps
> = memo(({ initialCategory = "deposit", allowApprovalOnPending = true }) => {
  const dispatch = useAppDispatch();
  const unifiedTransactions = useAppSelector(selectUnifiedVendorTransactions);
  const topUpsPagination = useAppSelector(
    (state) => state.vendorPortal.topUpsPagination
  );
  const isLoadingTopUps = useAppSelector(
    (state) => state.vendorPortal.isLoadingTopUps
  );
  const isLoadingMoreTopUps = useAppSelector(
    (state) => state.vendorPortal.isLoadingMoreTopUps
  );
  const incomingPagination = useAppSelector(
    (state) => state.vendorPortal.incomingPagination
  );
  const isLoadingIncoming = useAppSelector(
    (state) => state.vendorPortal.isLoadingIncoming
  );
  const isLoadingMoreIncoming = useAppSelector(
    (state) => state.vendorPortal.isLoadingMoreIncoming
  );
  const withdrawalsPagination = useAppSelector(
    (state) => state.vendorPortal.withdrawalsPagination
  );
  const isLoadingWithdrawals = useAppSelector(
    (state) => state.vendorPortal.isLoadingWithdrawals
  );
  const isLoadingMoreWithdrawals = useAppSelector(
    (state) => state.vendorPortal.isLoadingMoreWithdrawals
  );
  const isLoadingDashboard = useAppSelector(
    (state) => state.vendorPortal.isLoadingDashboard
  );
  const actionPendingId = useAppSelector(
    (state) => state.vendorPortal.actionPendingId
  );

  const [selectedCategory, setSelectedCategory] =
    useState<LedgerTabCategory>(initialCategory);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const activeTabMeta = useMemo(
    () =>
      CATEGORY_TABS.find((t) => t.key === selectedCategory) ?? CATEGORY_TABS[0],
    [selectedCategory]
  );

  const filteredTransactions = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    return unifiedTransactions.filter((txn) => {
      if (txn.type !== selectedCategory) return false;
      if (statusFilter !== "all" && txn.status !== statusFilter) return false;
      if (normalizedSearch) {
        const hay = `${txn.partyName} ${txn.subtitle ?? ""} ${txn.txnCode} ${txn.status}`.toLowerCase();
        if (!hay.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }, [unifiedTransactions, selectedCategory, statusFilter, searchQuery]);

  const activeCategoryPagination =
    selectedCategory === "deposit"
      ? incomingPagination
      : selectedCategory === "topup"
        ? topUpsPagination
        : withdrawalsPagination;
  const activeLoadingInitial =
    isLoadingDashboard ||
    (selectedCategory === "deposit"
      ? isLoadingIncoming
      : selectedCategory === "topup"
        ? isLoadingTopUps
        : isLoadingWithdrawals);
  const activeLoadingMore =
    selectedCategory === "deposit"
      ? isLoadingMoreIncoming
      : selectedCategory === "topup"
        ? isLoadingMoreTopUps
        : isLoadingMoreWithdrawals;

  const handleLoadMoreCategory = useCallback(() => {
    const nextPage = (activeCategoryPagination.page || 1) + 1;
    const limit = activeCategoryPagination.limit || 20;
    if (selectedCategory === "deposit") {
      void dispatch(
        fetchIncomingPaymentsThunk({ page: nextPage, limit, append: true })
      );
    } else if (selectedCategory === "topup") {
      void dispatch(
        fetchTopUpsBundleThunk({ page: nextPage, limit, append: true })
      );
    } else {
      void dispatch(
        fetchWithdrawalsBundleThunk({ page: nextPage, limit, append: true })
      );
    }
  }, [
    dispatch,
    selectedCategory,
    activeCategoryPagination.page,
    activeCategoryPagination.limit,
  ]);

  const handleCycleStatusFilter = useCallback(() => {
    setStatusFilter((prev) => {
      const idx = STATUS_FILTER_ORDER.indexOf(prev);
      return STATUS_FILTER_ORDER[(idx + 1) % STATUS_FILTER_ORDER.length];
    });
  }, []);

  const handleApprove = useCallback(
    (txn: VendorTransaction) => {
      confirmPlatformAction({
        title: "Confirm Approval",
        message: `Confirm and settle ${txn.txnCode}? This updates wallet balances immediately.`,
        confirmLabel: "Approve",
        onConfirm: async () => {
          try {
            if (txn.sourceKind === "client_payment") {
              await dispatch(approveIncomingPaymentThunk(txn.txnCode)).unwrap();
            } else if (txn.sourceKind === "withdrawal") {
              await dispatch(approveWithdrawalThunk(txn.txnCode)).unwrap();
            }
          } catch (err) {
            showPlatformAlert(
              "Action Failed",
              typeof err === "string" ? err : "Could not approve transaction."
            );
          }
        },
      });
    },
    [dispatch]
  );

  const handleReject = useCallback(
    (txn: VendorTransaction) => {
      confirmPlatformAction({
        title: "Reject Transaction",
        message: `Are you sure you want to reject ${txn.txnCode}?`,
        confirmLabel: "Reject",
        destructive: true,
        onConfirm: async () => {
          try {
            if (txn.sourceKind === "client_payment") {
              await dispatch(
                rejectIncomingPaymentThunk({ paymentId: txn.txnCode })
              ).unwrap();
            } else if (txn.sourceKind === "withdrawal") {
              await dispatch(
                rejectWithdrawalThunk({ withdrawalId: txn.txnCode })
              ).unwrap();
            }
          } catch (err) {
            showPlatformAlert(
              "Action Failed",
              typeof err === "string" ? err : "Could not reject transaction."
            );
          }
        },
      });
    },
    [dispatch]
  );

  const showApprovalButtons =
    allowApprovalOnPending &&
    (selectedCategory === "deposit" || selectedCategory === "withdraw");

  return (
    <View>
      <View style={styles.categoryRow}>
        {CATEGORY_TABS.map((tab) => {
          const isActive = tab.key === selectedCategory;
          return (
            <Pressable
              key={tab.key}
              style={[
                styles.categoryPill,
                isActive ? styles.categoryPillActive : null,
              ]}
              onPress={() => setSelectedCategory(tab.key)}
            >
              <View
                style={[
                  styles.categoryIconBox,
                  { backgroundColor: tab.badgeColor },
                ]}
              >
                <Feather name={tab.iconName} size={13} color="#FFFFFF" />
              </View>
              <Text
                style={[
                  styles.categoryLabel,
                  isActive ? styles.categoryLabelActive : null,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionLeft}>
          <Ionicons name="time-outline" size={16} color="#111827" />
          <Text style={styles.sectionTitle} numberOfLines={1}>
            {activeTabMeta.sectionTitle}
          </Text>
        </View>

        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: "#22C55E", borderColor: "#15803D" },
              ]}
            />
            <Text style={styles.legendText}>Approved</Text>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: "#FDE047", borderColor: "#CA8A04" },
              ]}
            />
            <Text style={styles.legendText}>Pending</Text>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: "#FDA4AF", borderColor: "#DC2626" },
              ]}
            />
            <Text style={styles.legendText}>Rejected</Text>
          </View>

          <Pressable
            style={[
              styles.filterButton,
              statusFilter !== "all" ? styles.filterButtonActive : null,
            ]}
            onPress={handleCycleStatusFilter}
            accessibilityRole="button"
            accessibilityLabel="Filter transactions by status"
          >
            <Ionicons
              name="options-outline"
              size={15}
              color={statusFilter !== "all" ? "#2621F3" : "#111827"}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={16} color="#9CA3AF" />
        <TextInput
          style={styles.searchInput}
          placeholder={`Search ${selectedCategory} ID, reference, or name...`}
          placeholderTextColor="#9CA3AF"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery ? (
          <Pressable onPress={() => setSearchQuery("")} hitSlop={8}>
            <Ionicons name="close-circle" size={16} color="#9CA3AF" />
          </Pressable>
        ) : null}
      </View>

      {statusFilter !== "all" ? (
        <View style={styles.activeFilterRow}>
          <Text style={styles.activeFilterText}>
            Filter: {statusFilter.toUpperCase()}
          </Text>
          <Pressable onPress={() => setStatusFilter("all")}>
            <Text style={styles.clearFilterText}>Reset</Text>
          </Pressable>
        </View>
      ) : null}

      {activeLoadingInitial && filteredTransactions.length === 0 ? (
        <CardListSkeleton count={4} />
      ) : filteredTransactions.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            No {selectedCategory} transactions found yet.
          </Text>
        </View>
      ) : (
        <>
          {filteredTransactions.map((txn) => (
            <TransactionRowCard
              key={`${txn.sourceKind}-${txn.id}`}
              transaction={txn}
              showApprovalActions={showApprovalButtons}
              isBusy={
                actionPendingId === txn.txnCode || actionPendingId === txn.id
              }
              onApprove={handleApprove}
              onReject={handleReject}
            />
          ))}

          {activeCategoryPagination.page < activeCategoryPagination.totalPages ? (
            <Pressable
              style={styles.loadMoreBtn}
              disabled={activeLoadingMore}
              onPress={handleLoadMoreCategory}
            >
              {activeLoadingMore ? (
                <ActivityIndicator size="small" color="#2621F3" />
              ) : (
                <Text style={styles.loadMoreBtnText}>
                  Load More{" "}
                  {selectedCategory === "deposit"
                    ? "Deposits"
                    : selectedCategory === "topup"
                      ? "Top-Ups"
                      : "Withdrawals"}{" "}
                  (Page {activeCategoryPagination.page} of{" "}
                  {activeCategoryPagination.totalPages})
                </Text>
              )}
            </Pressable>
          ) : null}
        </>
      )}
    </View>
    );
  }
);
VendorTransactionsExplorer.displayName = "VendorTransactionsExplorer";

const styles = StyleSheet.create({
  categoryRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  categoryPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    gap: 7,
  },
  categoryPillActive: {
    backgroundColor: "#2621F3",
    borderColor: "#2621F3",
  },
  categoryIconBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    justifyContent: "center",
    alignItems: "center",
  },
  categoryLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#1F2937",
  },
  categoryLabelActive: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    gap: 6,
  },
  sectionLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexShrink: 1,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#111827",
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 2.5,
    borderWidth: 1,
  },
  legendText: {
    fontSize: 10,
    fontWeight: "500",
    color: "#6B7280",
  },
  filterButton: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    justifyContent: "center",
    alignItems: "center",
  },
  filterButtonActive: {
    backgroundColor: "#EEF2FF",
    borderColor: "#6366F1",
  },
  activeFilterRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#EEF2FF",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 10,
  },
  activeFilterText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#3730A3",
  },
  clearFilterText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2621F3",
  },
  emptyBox: {
    backgroundColor: "#F9FAFB",
    borderRadius: 12,
    paddingVertical: 26,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  emptyText: {
    fontSize: 13,
    color: "#6B7280",
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    paddingHorizontal: 11,
    height: 40,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: "#111827",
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
});

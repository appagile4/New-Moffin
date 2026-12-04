import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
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
import { BalanceHeroCard } from "@/components/vendor/BalanceHeroCard";
import { VendorHeaderBar } from "@/components/vendor/VendorHeaderBar";
import { MetricsAndListSkeleton } from "@/components/vendor/VendorSkeletons";
import { VendorTransactionsExplorer } from "@/components/vendor/VendorTransactionsExplorer";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  fetchDashboardBundleThunk,
  fetchLedgerTransactionsThunk,
} from "@/store/slices/vendorPortalSlice";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import { getBottomSafePadding } from "@/utils/layout";
import {
  buildUnifiedVendorTransactions,
  computeWalletSummaryFromBackend,
  formatDateTimeLabel,
} from "@/utils/walletMetrics";

export default function VendorStatementScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const {
    wallet,
    overviewStats,
    topUps,
    incomingPayments,
    withdrawals,
    ledgerTransactions,
    ledgerPagination,
    isLoadingDashboard,
    isLoadingLedger,
    isLoadingMoreLedger,
  } = useAppSelector((state) => state.vendorPortal);

  const [viewMode, setViewMode] = useState<"operations" | "ledger">(
    "operations"
  );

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

        <View style={styles.modeSwitchRow}>
          <Pressable
            style={[
              styles.modeBtn,
              viewMode === "operations" ? styles.modeBtnActive : null,
            ]}
            onPress={() => setViewMode("operations")}
          >
            <Text
              style={[
                styles.modeBtnText,
                viewMode === "operations" ? styles.modeBtnTextActive : null,
              ]}
            >
              Transactions & Approvals
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.modeBtn,
              viewMode === "ledger" ? styles.modeBtnActive : null,
            ]}
            onPress={() => setViewMode("ledger")}
          >
            <Text
              style={[
                styles.modeBtnText,
                viewMode === "ledger" ? styles.modeBtnTextActive : null,
              ]}
            >
              Wallet Ledger ({ledgerPagination.total || ledgerTransactions.length})
            </Text>
          </Pressable>
        </View>

        {isLoadingDashboard && !wallet && ledgerTransactions.length === 0 ? (
          <MetricsAndListSkeleton count={4} />
        ) : viewMode === "operations" ? (
          <VendorTransactionsExplorer
            initialCategory="deposit"
            allowApprovalOnPending
          />
        ) : isLoadingLedger && ledgerTransactions.length === 0 ? (
          <MetricsAndListSkeleton count={4} />
        ) : ledgerTransactions.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No immutable ledger entries recorded yet.
            </Text>
          </View>
        ) : (
          <>
            {ledgerTransactions.map((entry) => {
              const isCredit =
                entry.transactionType === "CREDIT_TOPUP" ||
                entry.transactionType === "COMMISSION_CREDIT";
              return (
                <View key={entry.id} style={styles.ledgerCard}>
                  <View style={styles.ledgerRowTop}>
                    <Text style={styles.ledgerType}>
                      {entry.transactionType.replace(/_/g, " ")}
                    </Text>
                    <Text
                      style={[
                        styles.ledgerAmount,
                        { color: isCredit ? "#15803D" : "#DC2626" },
                      ]}
                    >
                      {isCredit ? "+" : "-"}{" "}
                      {formatAmountForCurrency(entry.amount, currency)}
                    </Text>
                  </View>
                  <Text style={styles.ledgerDesc}>
                    {entry.description || entry.referenceId}
                  </Text>
                  <View style={styles.ledgerRowBottom}>
                    <Text style={styles.ledgerMeta}>{entry.transactionNumber}</Text>
                    <Text style={styles.ledgerMeta}>
                      {formatDateTimeLabel(entry.createdAt)}
                    </Text>
                  </View>
                </View>
              );
            })}

            {ledgerPagination.page < ledgerPagination.totalPages ? (
              <Pressable
                style={styles.loadMoreBtn}
                disabled={isLoadingMoreLedger}
                onPress={() => {
                  void dispatch(
                    fetchLedgerTransactionsThunk({
                      page: ledgerPagination.page + 1,
                      limit: ledgerPagination.limit || 20,
                      append: true,
                    })
                  );
                }}
              >
                {isLoadingMoreLedger ? (
                  <ActivityIndicator size="small" color="#2621F3" />
                ) : (
                  <Text style={styles.loadMoreBtnText}>
                    Load More Ledger Entries ({ledgerTransactions.length} / {ledgerPagination.total})
                  </Text>
                )}
              </Pressable>
            ) : null}
          </>
        )}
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
  modeSwitchRow: {
    flexDirection: "row",
    backgroundColor: "#E5E7EB",
    borderRadius: 10,
    padding: 3,
    marginBottom: 14,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  modeBtnActive: {
    backgroundColor: "#FFFFFF",
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#4B5563",
  },
  modeBtnTextActive: {
    color: "#111827",
    fontWeight: "700",
  },
  emptyBox: {
    backgroundColor: "#FFFFFF",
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
  ledgerCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 13,
    marginBottom: 9,
  },
  ledgerRowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  ledgerType: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#111827",
  },
  ledgerAmount: {
    fontSize: 14,
    fontWeight: "800",
  },
  ledgerDesc: {
    fontSize: 12,
    color: "#4B5563",
    marginBottom: 6,
  },
  ledgerRowBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  ledgerMeta: {
    fontSize: 11,
    color: "#9CA3AF",
  },
  loadMoreBtn: {
    marginTop: 8,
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

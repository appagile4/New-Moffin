import React, { memo, useCallback, useMemo } from "react";
import {
  ActivityIndicator,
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
import { BalanceHeroCard } from "@/components/vendor/BalanceHeroCard";
import { VendorHeaderBar } from "@/components/vendor/VendorHeaderBar";
import { MetricsAndListSkeleton } from "@/components/vendor/VendorSkeletons";
import { VendorTransactionsExplorer } from "@/components/vendor/VendorTransactionsExplorer";
import { useVendorStatementTab } from "@/hooks/useVendorTabs";
import type { WalletLedgerTransaction } from "@/services/vendorPortalApi";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import { getBottomSafePadding } from "@/utils/layout";
import { formatDateTimeLabel } from "@/utils/walletMetrics";

const LedgerEntryCard = memo<{
  entry: WalletLedgerTransaction;
  currency: string;
}>(({ entry, currency }) => {
  const isCredit =
    entry.transactionType === "CREDIT_TOPUP" ||
    entry.transactionType === "COMMISSION_CREDIT";
  return (
    <View style={styles.ledgerCard}>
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
});
LedgerEntryCard.displayName = "LedgerEntryCard";

export default function VendorStatementScreen() {
  const insets = useSafeAreaInsets();
  const {
    wallet,
    currency,
    summary,
    viewMode,
    setViewMode,
    ledgerTransactions,
    ledgerPagination,
    isLoadingDashboard,
    isLoadingLedger,
    isLoadingMoreLedger,
    isRefreshing,
    handleRefresh,
    handleLoadMoreLedger,
  } = useVendorStatementTab();

  const contentContainerStyle = useMemo(
    () => [styles.scrollContent, { paddingBottom: getBottomSafePadding(insets) }],
    [insets]
  );

  const selectOperations = useCallback(
    () => setViewMode("operations"),
    [setViewMode]
  );
  const selectLedger = useCallback(() => setViewMode("ledger"), [setViewMode]);

  const listData = useMemo(
    () => (viewMode === "ledger" ? ledgerTransactions : []),
    [viewMode, ledgerTransactions]
  );

  const renderItem = useCallback(
    ({ item }: { item: WalletLedgerTransaction }) => (
      <LedgerEntryCard entry={item} currency={currency} />
    ),
    [currency]
  );

  const keyExtractor = useCallback(
    (item: WalletLedgerTransaction) => item.id,
    []
  );

  const listHeader = useMemo(
    () => (
      <>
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
            onPress={selectOperations}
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
            onPress={selectLedger}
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

        {viewMode === "operations" ? (
          isLoadingDashboard && !wallet && ledgerTransactions.length === 0 ? (
            <MetricsAndListSkeleton count={4} />
          ) : (
            <VendorTransactionsExplorer
              initialCategory="deposit"
              allowApprovalOnPending
            />
          )
        ) : null}
      </>
    ),
    [
      summary.pendingCount,
      summary.totalBalanceInr,
      viewMode,
      selectOperations,
      selectLedger,
      ledgerPagination.total,
      ledgerTransactions.length,
      isLoadingDashboard,
      wallet,
    ]
  );

  const listEmpty = useMemo(() => {
    if (viewMode !== "ledger") return undefined;
    if (isLoadingLedger && ledgerTransactions.length === 0) {
      return <MetricsAndListSkeleton count={4} />;
    }
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>
          No immutable ledger entries recorded yet.
        </Text>
      </View>
    );
  }, [viewMode, isLoadingLedger, ledgerTransactions.length]);

  const listFooter = useMemo(() => {
    if (viewMode !== "ledger") return undefined;
    if (ledgerPagination.page >= ledgerPagination.totalPages) return undefined;
    return (
      <Pressable
        style={styles.loadMoreBtn}
        disabled={isLoadingMoreLedger}
        onPress={handleLoadMoreLedger}
      >
        {isLoadingMoreLedger ? (
          <ActivityIndicator size="small" color="#2621F3" />
        ) : (
          <Text style={styles.loadMoreBtnText}>
            Load More Ledger Entries ({ledgerTransactions.length} /{" "}
            {ledgerPagination.total})
          </Text>
        )}
      </Pressable>
    );
  }, [
    viewMode,
    ledgerPagination.page,
    ledgerPagination.totalPages,
    ledgerPagination.total,
    isLoadingMoreLedger,
    handleLoadMoreLedger,
    ledgerTransactions.length,
  ]);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <FlatList
        data={listData}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={listFooter}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        onEndReached={viewMode === "ledger" ? handleLoadMoreLedger : undefined}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
        }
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

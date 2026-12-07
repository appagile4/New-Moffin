import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "@/store";
import {
  buildUnifiedVendorTransactions,
  computeWalletSummaryFromBackend,
  countPendingVendorItems,
} from "@/utils/walletMetrics";

const selectTopUps = (state: RootState) => state.vendorPortal.topUps;
const selectIncomingPayments = (state: RootState) =>
  state.vendorPortal.incomingPayments;
const selectWithdrawals = (state: RootState) => state.vendorPortal.withdrawals;
const selectWallet = (state: RootState) => state.vendorPortal.wallet;
const selectOverviewStats = (state: RootState) =>
  state.vendorPortal.overviewStats;

/**
 * Memoized pending actions counter avoiding transaction list sorting/allocations.
 */
export const selectPendingVendorCount = createSelector(
  [selectTopUps, selectIncomingPayments, selectWithdrawals],
  (topUps, incomingPayments, withdrawals) =>
    countPendingVendorItems({ topUps, incomingPayments, withdrawals })
);

/**
 * Memoized unified transaction list shared across Dashboard and Statement tabs.
 */
export const selectUnifiedVendorTransactions = createSelector(
  [selectTopUps, selectIncomingPayments, selectWithdrawals],
  (topUps, incomingPayments, withdrawals) =>
    buildUnifiedVendorTransactions({
      topUps,
      incomingPayments,
      withdrawals,
    })
);

/**
 * Memoized top-5 recent transactions slice for Dashboard first paint.
 */
export const selectRecentDashboardTransactions = createSelector(
  [selectUnifiedVendorTransactions],
  (transactions) => transactions.slice(0, 5)
);

/**
 * Memoized wallet & overview KPI summary shared across Dashboard and tabs.
 */
export const selectVendorWalletSummary = createSelector(
  [selectWallet, selectOverviewStats, selectPendingVendorCount],
  (wallet, overviewStats, pendingCount) =>
    computeWalletSummaryFromBackend({
      wallet,
      overviewStats,
      unifiedTransactions: [],
      pendingCountOverride: pendingCount,
    })
);

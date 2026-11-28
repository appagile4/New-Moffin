import type {
  OverviewPeriod,
  VendorTransaction,
} from "@/store/slices/vendorWalletSlice";

export interface WalletSummary {
  totalBalanceUsd: number;
  totalTopupUsd: number;
  totalDepositUsd: number;
  totalWithdrawUsd: number;
  totalCommissionUsd: number;
  pendingCount: number;
}

const isTransactionInPeriod = (
  txn: VendorTransaction,
  period: OverviewPeriod
): boolean => {
  if (period === "all_time") return true;
  if (period === "this_week") return txn.period === "this_week";
  return txn.period === "this_week" || txn.period === "this_month";
};

export const computeWalletSummary = (
  transactions: VendorTransaction[],
  period: OverviewPeriod
): WalletSummary => {
  let totalBalanceUsd = 0;
  let totalTopupUsd = 0;
  let totalDepositUsd = 0;
  let totalWithdrawUsd = 0;
  let totalCommissionUsd = 0;
  let pendingCount = 0;

  for (const txn of transactions) {
    if (txn.status === "pending") {
      pendingCount += 1;
    }

    if (txn.status === "approved") {
      if (txn.type === "topup" || txn.type === "deposit") {
        totalBalanceUsd += txn.amountUsd;
      } else {
        totalBalanceUsd -= txn.amountUsd;
      }
    }

    if (!isTransactionInPeriod(txn, period) || txn.status === "rejected") {
      continue;
    }

    if (txn.type === "topup" && txn.status === "approved") {
      totalTopupUsd += txn.amountUsd;
    } else if (txn.type === "deposit" && txn.status === "approved") {
      totalDepositUsd += txn.amountUsd;
    } else if (txn.type === "withdraw" && txn.status === "approved") {
      totalWithdrawUsd += txn.amountUsd;
    }

    if (txn.status === "approved") {
      totalCommissionUsd += txn.commissionEarnedUsd;
    }
  }

  return {
    totalBalanceUsd: Number(totalBalanceUsd.toFixed(2)),
    totalTopupUsd: Number(totalTopupUsd.toFixed(2)),
    totalDepositUsd: Number(totalDepositUsd.toFixed(2)),
    totalWithdrawUsd: Number(totalWithdrawUsd.toFixed(2)),
    totalCommissionUsd: Number(totalCommissionUsd.toFixed(2)),
    pendingCount,
  };
};

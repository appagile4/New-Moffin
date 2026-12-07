import type {
  ClientPaymentRequestItem,
  TopUpRequestItem,
  VendorOverviewStats,
  VendorWalletSummary,
  VendorWithdrawalItem,
} from "@/services/vendorPortalApi";
import type {
  TransactionStatus,
  VendorTransaction,
} from "@/store/slices/vendorWalletSlice";

export interface WalletSummary {
  totalBalanceInr: number;
  availableBalanceInr: number;
  commissionBalanceInr: number;
  totalTopupInr: number;
  totalDepositInr: number;
  totalWithdrawInr: number;
  totalCommissionInr: number;
  pendingCount: number;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const DATE_LABEL_CACHE = new Map<string, string>();
const MAX_DATE_CACHE_SIZE = 500;

/**
 * Fast cached date-time formatter avoiding repeated Intl.DateTimeFormat allocations
 * inside hot transaction list renders on Android Hermes.
 */
export const formatDateTimeLabel = (isoDate?: string | null): string => {
  if (!isoDate) return "—";

  const cached = DATE_LABEL_CACHE.get(isoDate);
  if (cached !== undefined) return cached;

  const ms = Date.parse(isoDate);
  if (Number.isNaN(ms)) return "—";

  const parsed = new Date(ms);
  const day = parsed.getDate();
  const month = SHORT_MONTHS[parsed.getMonth()];
  const year = parsed.getFullYear();

  const rawHours = parsed.getHours();
  const ampm = rawHours >= 12 ? "PM" : "AM";
  const hour12 = rawHours % 12 || 12;
  const hourStr = hour12 < 10 ? `0${hour12}` : String(hour12);
  const mins = parsed.getMinutes();
  const minStr = mins < 10 ? `0${mins}` : String(mins);

  const formatted = `${day} ${month}, ${year} • ${hourStr}:${minStr} ${ampm}`;
  if (DATE_LABEL_CACHE.size >= MAX_DATE_CACHE_SIZE) {
    DATE_LABEL_CACHE.clear();
  }
  DATE_LABEL_CACHE.set(isoDate, formatted);
  return formatted;
};

const mapTopUpStatus = (status: string): TransactionStatus => {
  if (status === "COMPLETED" || status === "APPROVED") return "approved";
  if (status === "REJECTED" || status === "CANCELLED") return "rejected";
  return "pending";
};

const mapClientPaymentStatus = (status: string): TransactionStatus => {
  if (status === "APPROVED" || status === "COMPLETED") return "approved";
  if (status === "REJECTED" || status === "FAILED" || status === "REFUNDED") {
    return "rejected";
  }
  return "pending";
};

const mapWithdrawalStatus = (status: string): TransactionStatus => {
  if (status === "APPROVED") return "approved";
  if (status === "REJECTED") return "rejected";
  return "pending";
};

interface SortableVendorTransaction {
  txn: VendorTransaction;
  sortMs: number;
}

const parseSortMs = (iso?: string | null): number => {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
};

export const countPendingVendorItems = ({
  topUps,
  incomingPayments,
  withdrawals,
}: {
  topUps: TopUpRequestItem[];
  incomingPayments: ClientPaymentRequestItem[];
  withdrawals: VendorWithdrawalItem[];
}): number => {
  let pending = 0;

  for (let i = 0; i < topUps.length; i += 1) {
    const item = topUps[i];
    const allocations = item.adminResponse?.destinationAllocations;
    if (allocations && allocations.length > 0) {
      const confs = item.confirmations ?? [];
      for (let j = 0; j < allocations.length; j += 1) {
        const alloc = allocations[j];
        let matchedStatus: string | null = null;
        for (let k = 0; k < confs.length; k += 1) {
          if (confs[k].paymentDestinationId === alloc.destinationId) {
            if (confs[k].status === "APPROVED") {
              matchedStatus = "APPROVED";
              break;
            }
            if (confs[k].status === "PAYMENT_SUBMITTED") {
              matchedStatus = "PAYMENT_SUBMITTED";
            } else if (!matchedStatus) {
              matchedStatus = confs[k].status;
            }
          }
        }
        const status = matchedStatus
          ? matchedStatus === "APPROVED"
            ? "approved"
            : matchedStatus === "REJECTED"
              ? "rejected"
              : "pending"
          : mapTopUpStatus(item.status);
        if (status === "pending") pending += 1;
      }
    } else if (mapTopUpStatus(item.status) === "pending") {
      pending += 1;
    }
  }

  for (let i = 0; i < incomingPayments.length; i += 1) {
    if (mapClientPaymentStatus(incomingPayments[i].status) === "pending") {
      pending += 1;
    }
  }

  for (let i = 0; i < withdrawals.length; i += 1) {
    if (mapWithdrawalStatus(withdrawals[i].status) === "pending") {
      pending += 1;
    }
  }

  return pending;
};

export const buildUnifiedVendorTransactions = ({
  topUps,
  incomingPayments,
  withdrawals,
}: {
  topUps: TopUpRequestItem[];
  incomingPayments: ClientPaymentRequestItem[];
  withdrawals: VendorWithdrawalItem[];
}): VendorTransaction[] => {
  const combined: SortableVendorTransaction[] = [];

  for (let i = 0; i < topUps.length; i += 1) {
    const item = topUps[i];
    const allocations = item.adminResponse?.destinationAllocations ?? [];

    if (allocations.length > 0) {
      const confs = item.confirmations ?? [];
      for (let index = 0; index < allocations.length; index += 1) {
        const alloc = allocations[index];
        let matchingConf = undefined;
        for (let k = 0; k < confs.length; k += 1) {
          const c = confs[k];
          if (c.paymentDestinationId === alloc.destinationId) {
            if (c.status === "APPROVED") {
              matchingConf = c;
              break;
            }
            if (
              c.status === "PAYMENT_SUBMITTED" ||
              !matchingConf
            ) {
              matchingConf = c;
            }
          }
        }

        let legStatus: TransactionStatus;
        if (matchingConf) {
          if (matchingConf.status === "APPROVED") legStatus = "approved";
          else if (matchingConf.status === "REJECTED") legStatus = "rejected";
          else legStatus = "pending";
        } else {
          legStatus = mapTopUpStatus(item.status);
        }

        const destName =
          alloc.destination?.name ||
          alloc.destinationName ||
          alloc.name ||
          `Account ${index + 1}`;
        const legAmount = Number(
          matchingConf?.amountPaid ??
            alloc.assignedAmount ??
            alloc.amount ??
            0
        );
        const timestamp =
          matchingConf?.verifiedAt ||
          matchingConf?.updatedAt ||
          matchingConf?.createdAt ||
          item.updatedAt ||
          item.createdAt;
        const legSubtitle = matchingConf
          ? `${matchingConf.status.replace(/_/g, " ")} • UTR: ${matchingConf.transactionId}`
          : item.status === "AWAITING_PAYMENT"
            ? `Split ${index + 1}/${allocations.length} • Awaiting Payment`
            : item.status.replace(/_/g, " ");

        combined.push({
          sortMs: parseSortMs(timestamp),
          txn: {
            id: `${item.id}-${alloc.destinationId}`,
            txnCode: item.topUpId,
            type: "topup",
            status: legStatus,
            partyName: `Top-up · ${destName}`,
            amountInr: legAmount,
            createdAtLabel: formatDateTimeLabel(timestamp),
            createdAtIso: timestamp,
            commissionEarnedInr: 0,
            sourceKind: "topup",
            canVendorAct: false,
            subtitle: legSubtitle,
          },
        });
      }
      continue;
    }

    const latestConf = (item.confirmations ?? [])[0];
    const ts = item.updatedAt || item.createdAt;
    combined.push({
      sortMs: parseSortMs(ts),
      txn: {
        id: item.id,
        txnCode: item.topUpId,
        type: "topup",
        status: mapTopUpStatus(item.status),
        partyName: `Top-up (${item.preferredPaymentMethod.toUpperCase()})`,
        amountInr:
          Number(item.adminResponse?.approvedAmount || 0) ||
          item.requestedAmount,
        createdAtLabel: formatDateTimeLabel(ts),
        createdAtIso: ts,
        commissionEarnedInr: 0,
        sourceKind: "topup",
        canVendorAct: false,
        subtitle: latestConf?.transactionId
          ? `${item.status.replace(/_/g, " ")} • UTR: ${latestConf.transactionId}`
          : item.status.replace(/_/g, " "),
      },
    });
  }

  for (let i = 0; i < incomingPayments.length; i += 1) {
    const item = incomingPayments[i];
    const clientName = item.client
      ? `${item.client.firstName} ${item.client.lastName}`.trim()
      : `Client #${item.clientId.slice(0, 6).toUpperCase()}`;

    const canAct =
      item.status === "AWAITING_VENDOR_VERIFICATION" ||
      item.status === "PAYMENT_SUBMITTED" ||
      item.status === "ASSIGNED" ||
      item.status === "ALLOCATED";

    const ts = item.updatedAt || item.createdAt;
    combined.push({
      sortMs: parseSortMs(ts),
      txn: {
        id: item.id,
        txnCode: item.transactionId,
        type: "deposit",
        status: mapClientPaymentStatus(item.status),
        partyName: clientName,
        amountInr:
          item.approvedAmount ||
          item.submittedAmount ||
          item.allocatedAmount ||
          item.requestedAmount,
        createdAtLabel: formatDateTimeLabel(ts),
        createdAtIso: ts,
        commissionEarnedInr: item.commissionAmount || 0,
        sourceKind: "client_payment",
        canVendorAct: canAct,
        subtitle: item.externalTransactionId
          ? `UTR: ${item.externalTransactionId}`
          : item.status.replace(/_/g, " "),
      },
    });
  }

  for (let i = 0; i < withdrawals.length; i += 1) {
    const item = withdrawals[i];
    const details = item.destinationDetails ?? {};
    const destName = String(
      details.bankName || details.walletName || details.walletId || "Commission Payout"
    );
    const ts = item.updatedAt || item.createdAt;

    combined.push({
      sortMs: parseSortMs(ts),
      txn: {
        id: item.id,
        txnCode: item.withdrawalId,
        type: "withdraw",
        status: mapWithdrawalStatus(item.status),
        partyName: destName,
        amountInr: item.amount,
        createdAtLabel: formatDateTimeLabel(ts),
        createdAtIso: ts,
        commissionEarnedInr: 0,
        sourceKind: "withdrawal",
        canVendorAct: item.status === "PAYMENT_SENT_BY_ADMIN",
        subtitle:
          item.status === "PAYMENT_SENT_BY_ADMIN"
            ? `UTR: ${item.adminPaymentDetails?.transactionId || "Confirm payout"}`
            : item.status.replace(/_/g, " "),
      },
    });
  }

  combined.sort((a, b) => b.sortMs - a.sortMs);
  const result = new Array<VendorTransaction>(combined.length);
  for (let i = 0; i < combined.length; i += 1) {
    result[i] = combined[i].txn;
  }
  return result;
};

export const computeWalletSummaryFromBackend = ({
  wallet,
  overviewStats,
  unifiedTransactions,
  pendingCountOverride,
}: {
  wallet: VendorWalletSummary | null;
  overviewStats: VendorOverviewStats | null;
  unifiedTransactions: VendorTransaction[];
  pendingCountOverride?: number;
}): WalletSummary => {
  let pendingCount = pendingCountOverride ?? 0;
  if (pendingCountOverride === undefined) {
    for (let i = 0; i < unifiedTransactions.length; i += 1) {
      if (unifiedTransactions[i].status === "pending") {
        pendingCount += 1;
      }
    }
  }

  return {
    totalBalanceInr: Number((wallet?.balance ?? 0).toFixed(2)),
    availableBalanceInr: Number((wallet?.availableBalance ?? 0).toFixed(2)),
    commissionBalanceInr: Number((wallet?.commissionBalance ?? 0).toFixed(2)),
    totalTopupInr: Number((overviewStats?.totalTopUp ?? 0).toFixed(2)),
    totalDepositInr: Number((overviewStats?.totalDeposit ?? 0).toFixed(2)),
    totalWithdrawInr: Number((overviewStats?.totalWithdraw ?? 0).toFixed(2)),
    totalCommissionInr: Number((overviewStats?.totalCommission ?? 0).toFixed(2)),
    pendingCount,
  };
};

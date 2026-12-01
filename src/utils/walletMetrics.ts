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

export const formatDateTimeLabel = (isoDate?: string | null): string => {
  if (!isoDate) return "—";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "—";

  const day = parsed.getDate();
  const month = parsed.toLocaleString("en-US", { month: "short" });
  const year = parsed.getFullYear();
  const time = parsed.toLocaleString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${day} ${month}, ${year} • ${time}`;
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

export const buildUnifiedVendorTransactions = ({
  topUps,
  incomingPayments,
  withdrawals,
}: {
  topUps: TopUpRequestItem[];
  incomingPayments: ClientPaymentRequestItem[];
  withdrawals: VendorWithdrawalItem[];
}): VendorTransaction[] => {
  const mappedTopUps: VendorTransaction[] = topUps.flatMap((item) => {
    const allocations = item.adminResponse?.destinationAllocations ?? [];

    if (allocations.length > 0) {
      return allocations.map((alloc, index) => {
        const destConfirmations = (item.confirmations ?? []).filter(
          (c) => c.paymentDestinationId === alloc.destinationId
        );
        const matchingConf =
          destConfirmations.find((c) => c.status === "APPROVED") ??
          destConfirmations.find((c) => c.status === "PAYMENT_SUBMITTED") ??
          destConfirmations[0];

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

        return {
          id: `${item.id}-${alloc.destinationId}`,
          txnCode: item.topUpId,
          type: "topup" as const,
          status: legStatus,
          partyName: `Top-up · ${destName}`,
          amountInr: legAmount,
          createdAtLabel: formatDateTimeLabel(timestamp),
          createdAtIso: timestamp,
          commissionEarnedInr: 0,
          sourceKind: "topup" as const,
          canVendorAct: false,
          subtitle: legSubtitle,
        };
      });
    }

    const latestConf = (item.confirmations ?? [])[0];
    return [
      {
        id: item.id,
        txnCode: item.topUpId,
        type: "topup" as const,
        status: mapTopUpStatus(item.status),
        partyName: `Top-up (${item.preferredPaymentMethod.toUpperCase()})`,
        amountInr:
          Number(item.adminResponse?.approvedAmount || 0) ||
          item.requestedAmount,
        createdAtLabel: formatDateTimeLabel(item.updatedAt || item.createdAt),
        createdAtIso: item.updatedAt || item.createdAt,
        commissionEarnedInr: 0,
        sourceKind: "topup" as const,
        canVendorAct: false,
        subtitle: latestConf?.transactionId
          ? `${item.status.replace(/_/g, " ")} • UTR: ${latestConf.transactionId}`
          : item.status.replace(/_/g, " "),
      },
    ];
  });

  const mappedDeposits: VendorTransaction[] = incomingPayments.map((item) => {
    const clientName = item.client
      ? `${item.client.firstName} ${item.client.lastName}`.trim()
      : `Client #${item.clientId.slice(0, 6).toUpperCase()}`;

    const canAct = [
      "AWAITING_VENDOR_VERIFICATION",
      "PAYMENT_SUBMITTED",
      "ASSIGNED",
      "ALLOCATED",
    ].includes(item.status);

    return {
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
      createdAtLabel: formatDateTimeLabel(item.updatedAt || item.createdAt),
      createdAtIso: item.updatedAt || item.createdAt,
      commissionEarnedInr: item.commissionAmount || 0,
      sourceKind: "client_payment",
      canVendorAct: canAct,
      subtitle: item.externalTransactionId
        ? `UTR: ${item.externalTransactionId}`
        : item.status.replace(/_/g, " "),
    };
  });

  const mappedWithdrawals: VendorTransaction[] = withdrawals.map((item) => {
    const details = item.destinationDetails ?? {};
    const destName = String(
      details.bankName || details.walletName || details.walletId || "Commission Payout"
    );

    return {
      id: item.id,
      txnCode: item.withdrawalId,
      type: "withdraw",
      status: mapWithdrawalStatus(item.status),
      partyName: destName,
      amountInr: item.amount,
      createdAtLabel: formatDateTimeLabel(item.updatedAt || item.createdAt),
      createdAtIso: item.updatedAt || item.createdAt,
      commissionEarnedInr: 0,
      sourceKind: "withdrawal",
      canVendorAct: item.status === "PAYMENT_SENT_BY_ADMIN",
      subtitle:
        item.status === "PAYMENT_SENT_BY_ADMIN"
          ? `UTR: ${item.adminPaymentDetails?.transactionId || "Confirm payout"}`
          : item.status.replace(/_/g, " "),
    };
  });

  return [...mappedTopUps, ...mappedDeposits, ...mappedWithdrawals].sort(
    (a, b) =>
      new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
  );
};

export const computeWalletSummaryFromBackend = ({
  wallet,
  overviewStats,
  unifiedTransactions,
}: {
  wallet: VendorWalletSummary | null;
  overviewStats: VendorOverviewStats | null;
  unifiedTransactions: VendorTransaction[];
}): WalletSummary => {
  const pendingCount = unifiedTransactions.filter(
    (t) => t.status === "pending"
  ).length;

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

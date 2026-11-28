import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { signOutVendorThunk } from "./vendorAuthSlice";

export type WalletCurrency = "USD" | "INR" | "EUR";
export type OverviewPeriod = "this_month" | "this_week" | "all_time";
export type TransactionType = "topup" | "deposit" | "withdraw" | "transfer";
export type TransactionStatus = "approved" | "pending" | "rejected";

export interface VendorTransaction {
  id: string;
  txnCode: string;
  type: TransactionType;
  status: TransactionStatus;
  partyName: string;
  amountUsd: number;
  createdAtLabel: string;
  commissionEarnedUsd: number;
  period: "this_week" | "this_month" | "older";
}

export interface VendorWalletState {
  currency: WalletCurrency;
  period: OverviewPeriod;
  transactions: VendorTransaction[];
}

const CURRENCY_ORDER: WalletCurrency[] = ["USD", "INR", "EUR"];

const CURRENCY_CONFIG: Record<
  WalletCurrency,
  { symbol: string; rateFromUsd: number }
> = {
  USD: { symbol: "$", rateFromUsd: 1 },
  INR: { symbol: "₹", rateFromUsd: 80.26 },
  EUR: { symbol: "€", rateFromUsd: 0.92 },
};

const INITIAL_TRANSACTIONS: VendorTransaction[] = [
  {
    id: "txn-1",
    txnCode: "TXN-9897-9801",
    type: "topup",
    status: "approved",
    partyName: "John Dow",
    amountUsd: 12500.0,
    createdAtLabel: "24 May, 2026 • 10:45 AM",
    commissionEarnedUsd: 125.0,
    period: "this_week",
  },
  {
    id: "txn-2",
    txnCode: "TXN-9897-9802",
    type: "deposit",
    status: "pending",
    partyName: "John Dow",
    amountUsd: 1450.0,
    createdAtLabel: "24 May, 2026 • 10:45 AM",
    commissionEarnedUsd: 14.5,
    period: "this_week",
  },
  {
    id: "txn-3",
    txnCode: "TXN-9897-9803",
    type: "withdraw",
    status: "rejected",
    partyName: "John Dow",
    amountUsd: 456.98,
    createdAtLabel: "24 May, 2026 • 10:45 AM",
    commissionEarnedUsd: 0,
    period: "this_week",
  },
  {
    id: "txn-4",
    txnCode: "TXN-9897-9804",
    type: "deposit",
    status: "approved",
    partyName: "Elena Vance",
    amountUsd: 9420.5,
    createdAtLabel: "23 May, 2026 • 04:20 PM",
    commissionEarnedUsd: 94.21,
    period: "this_week",
  },
  {
    id: "txn-5",
    txnCode: "TXN-9897-9805",
    type: "withdraw",
    status: "pending",
    partyName: "Marcus Reid",
    amountUsd: 840.25,
    createdAtLabel: "23 May, 2026 • 01:15 PM",
    commissionEarnedUsd: 8.4,
    period: "this_week",
  },
  {
    id: "txn-6",
    txnCode: "TXN-9897-9806",
    type: "topup",
    status: "approved",
    partyName: "Noah Brooks",
    amountUsd: 6850.0,
    createdAtLabel: "21 May, 2026 • 09:30 AM",
    commissionEarnedUsd: 68.5,
    period: "this_month",
  },
  {
    id: "txn-7",
    txnCode: "TXN-9897-9807",
    type: "deposit",
    status: "pending",
    partyName: "Hannah Kim",
    amountUsd: 1120.0,
    createdAtLabel: "20 May, 2026 • 06:10 PM",
    commissionEarnedUsd: 11.2,
    period: "this_week",
  },
  {
    id: "txn-8",
    txnCode: "TXN-9897-9808",
    type: "withdraw",
    status: "pending",
    partyName: "Devon Ross",
    amountUsd: 540.0,
    createdAtLabel: "19 May, 2026 • 03:45 PM",
    commissionEarnedUsd: 5.4,
    period: "this_week",
  },
  {
    id: "txn-9",
    txnCode: "TXN-9897-9809",
    type: "deposit",
    status: "approved",
    partyName: "Priya Verma",
    amountUsd: 4150.48,
    createdAtLabel: "18 May, 2026 • 11:05 AM",
    commissionEarnedUsd: 41.5,
    period: "this_month",
  },
  {
    id: "txn-10",
    txnCode: "TXN-9897-9810",
    type: "withdraw",
    status: "approved",
    partyName: "Liam Carter",
    amountUsd: 4255.0,
    createdAtLabel: "16 May, 2026 • 02:50 PM",
    commissionEarnedUsd: 42.55,
    period: "this_month",
  },
  {
    id: "txn-11",
    txnCode: "TXN-9897-9811",
    type: "transfer",
    status: "approved",
    partyName: "Sofia Lin",
    amountUsd: 3900.0,
    createdAtLabel: "15 May, 2026 • 08:15 AM",
    commissionEarnedUsd: 0,
    period: "this_month",
  },
  {
    id: "txn-12",
    txnCode: "TXN-9897-9812",
    type: "topup",
    status: "rejected",
    partyName: "Kevin Cole",
    amountUsd: 620.0,
    createdAtLabel: "12 May, 2026 • 05:30 PM",
    commissionEarnedUsd: 0,
    period: "this_month",
  },
  {
    id: "txn-13",
    txnCode: "TXN-9897-9813",
    type: "topup",
    status: "pending",
    partyName: "Aarav Mehta",
    amountUsd: 980.0,
    createdAtLabel: "11 May, 2026 • 12:00 PM",
    commissionEarnedUsd: 9.8,
    period: "this_week",
  },
  {
    id: "txn-14",
    txnCode: "TXN-9897-9814",
    type: "deposit",
    status: "rejected",
    partyName: "Lucas Meyer",
    amountUsd: 950.0,
    createdAtLabel: "29 Apr, 2026 • 04:40 PM",
    commissionEarnedUsd: 0,
    period: "older",
  },
  {
    id: "txn-15",
    txnCode: "TXN-9897-9815",
    type: "withdraw",
    status: "rejected",
    partyName: "Chloe Grant",
    amountUsd: 710.0,
    createdAtLabel: "24 Apr, 2026 • 09:10 AM",
    commissionEarnedUsd: 0,
    period: "older",
  },
];

const initialState: VendorWalletState = {
  currency: "USD",
  period: "this_month",
  transactions: INITIAL_TRANSACTIONS,
};

export const formatAmountForCurrency = (
  amountUsd: number,
  currency: WalletCurrency
): string => {
  const { symbol, rateFromUsd } = CURRENCY_CONFIG[currency];
  const converted = amountUsd * rateFromUsd;
  const formatted = converted.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${symbol} ${formatted}`;
};

export const formatInrEquivalent = (amountUsd: number): string => {
  const inr = amountUsd * CURRENCY_CONFIG.INR.rateFromUsd;
  const formatted = inr.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `~ ${formatted} INR`;
};

const formatNowTimestamp = (): string => {
  const now = new Date();
  const day = now.getDate();
  const month = now.toLocaleString("en-US", { month: "short" });
  const year = now.getFullYear();
  const time = now.toLocaleString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${day} ${month}, ${year} • ${time}`;
};

const vendorWalletSlice = createSlice({
  name: "vendorWallet",
  initialState,
  reducers: {
    cycleCurrency: (state) => {
      const idx = CURRENCY_ORDER.indexOf(state.currency);
      state.currency = CURRENCY_ORDER[(idx + 1) % CURRENCY_ORDER.length];
    },
    setOverviewPeriod: (state, action: PayloadAction<OverviewPeriod>) => {
      state.period = action.payload;
    },
    approveTransaction: (state, action: PayloadAction<string>) => {
      const txn = state.transactions.find((item) => item.id === action.payload);
      if (txn && txn.status === "pending") {
        txn.status = "approved";
      }
    },
    rejectTransaction: (state, action: PayloadAction<string>) => {
      const txn = state.transactions.find((item) => item.id === action.payload);
      if (txn && txn.status === "pending") {
        txn.status = "rejected";
        txn.commissionEarnedUsd = 0;
      }
    },
    addQuickTransaction: (
      state,
      action: PayloadAction<{
        type: TransactionType;
        partyName: string;
        amountUsd: number;
        commissionRate: number;
      }>
    ) => {
      const { type, partyName, amountUsd, commissionRate } = action.payload;
      const suffix = Math.floor(1000 + Math.random() * 9000);
      const isPendingByDefault = type === "deposit" || type === "withdraw";
      state.transactions.unshift({
        id: `txn-${Date.now()}`,
        txnCode: `TXN-9897-${suffix}`,
        type,
        status: isPendingByDefault ? "pending" : "approved",
        partyName: partyName.trim() || "Self Wallet",
        amountUsd,
        createdAtLabel: formatNowTimestamp(),
        commissionEarnedUsd:
          type === "transfer"
            ? 0
            : Number(((amountUsd * commissionRate) / 100).toFixed(2)),
        period: "this_week",
      });
    },
  },
  extraReducers: (builder) => {
    builder.addCase(signOutVendorThunk.fulfilled, () => initialState);
  },
});

export const {
  cycleCurrency,
  setOverviewPeriod,
  approveTransaction,
  rejectTransaction,
  addQuickTransaction,
} = vendorWalletSlice.actions;

export default vendorWalletSlice.reducer;

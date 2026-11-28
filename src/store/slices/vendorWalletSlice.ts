import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { signOutVendorThunk } from "./vendorAuthSlice";

export type WalletCurrency = "INR" | "USD" | "EUR";
export type OverviewPeriod = "this_month" | "this_week" | "all_time";
export type TransactionType = "topup" | "deposit" | "withdraw" | "transfer";
export type TransactionStatus = "approved" | "pending" | "rejected";

export interface VendorTransaction {
  id: string;
  txnCode: string;
  type: TransactionType;
  status: TransactionStatus;
  partyName: string;
  amountInr: number;
  createdAtLabel: string;
  createdAtIso: string;
  commissionEarnedInr: number;
  sourceKind: "topup" | "client_payment" | "withdrawal" | "ledger";
  canVendorAct: boolean;
  subtitle?: string | null;
}

export interface VendorWalletState {
  currency: WalletCurrency;
  period: OverviewPeriod;
}

const CURRENCY_ORDER: WalletCurrency[] = ["INR", "USD", "EUR"];

const CURRENCY_CONFIG: Record<
  WalletCurrency,
  { symbol: string; rateFromInr: number; locale: string }
> = {
  INR: { symbol: "₹", rateFromInr: 1, locale: "en-IN" },
  USD: { symbol: "$", rateFromInr: 1 / 84.5, locale: "en-US" },
  EUR: { symbol: "€", rateFromInr: 1 / 91.5, locale: "en-US" },
};

const initialState: VendorWalletState = {
  currency: "INR",
  period: "this_month",
};

export const formatAmountForCurrency = (
  amountInr: number,
  currency: WalletCurrency
): string => {
  const { symbol, rateFromInr, locale } = CURRENCY_CONFIG[currency];
  const converted = (Number(amountInr) || 0) * rateFromInr;
  const formatted = converted.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${symbol} ${formatted}`;
};

export const formatSecondaryEquivalent = (
  amountInr: number,
  currency: WalletCurrency
): string => {
  if (currency === "INR") {
    const usd = (Number(amountInr) || 0) * CURRENCY_CONFIG.USD.rateFromInr;
    return `~ $ ${usd.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} USD`;
  }
  const inr = Number(amountInr) || 0;
  return `~ ₹ ${inr.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} INR`;
};

export const toApiTimeframe = (
  period: OverviewPeriod
): "week" | "month" | "all" => {
  if (period === "this_week") return "week";
  if (period === "all_time") return "all";
  return "month";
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
  },
  extraReducers: (builder) => {
    builder.addCase(signOutVendorThunk.fulfilled, () => initialState);
  },
});

export const { cycleCurrency, setOverviewPeriod } = vendorWalletSlice.actions;

export default vendorWalletSlice.reducer;

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createAsyncThunk,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import {
  formatAmountForCurrency,
  formatSecondaryEquivalent,
  getDefaultCurrencyForVendor,
  getDefaultHeroCurrencies,
  normalizeCurrencyCode,
  normalizeHeroCurrencies,
  type WalletCurrency,
} from "@/constants/currencies";
import type { VendorProfile } from "@/services/vendorAuthApi";
import { signOutVendorThunk } from "./vendorAuthSlice";

export {
  formatAmountForCurrency,
  formatSecondaryEquivalent,
  type WalletCurrency,
};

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
  defaultCurrency: WalletCurrency;
  heroCurrencies: [WalletCurrency, WalletCurrency, WalletCurrency];
  hasCustomCurrency: boolean;
  hasCustomHeroCurrencies: boolean;
  period: OverviewPeriod;
  isHydrated: boolean;
}

interface PersistedCurrencyPrefs {
  currency?: string;
  heroCurrencies?: string[];
  hasCustomCurrency?: boolean;
  hasCustomHeroCurrencies?: boolean;
}

const CURRENCY_PREFS_PREFIX = "@moffin_vendor_currency_prefs";

const getCurrencyPrefsKey = (vendorId?: string | null): string =>
  vendorId ? `${CURRENCY_PREFS_PREFIX}:${vendorId}` : CURRENCY_PREFS_PREFIX;

const loadPersistedPrefs = async (
  vendorId?: string | null
): Promise<PersistedCurrencyPrefs | null> => {
  try {
    const raw = await AsyncStorage.getItem(getCurrencyPrefsKey(vendorId));
    if (!raw) return null;
    return JSON.parse(raw) as PersistedCurrencyPrefs;
  } catch {
    return null;
  }
};

const savePersistedPrefs = async (
  vendorId: string | null | undefined,
  prefs: PersistedCurrencyPrefs
): Promise<void> => {
  try {
    await AsyncStorage.setItem(
      getCurrencyPrefsKey(vendorId),
      JSON.stringify(prefs)
    );
  } catch {
    // Non-fatal persistence error
  }
};

const initialDefault = "INR";

const initialState: VendorWalletState = {
  currency: initialDefault,
  defaultCurrency: initialDefault,
  heroCurrencies: getDefaultHeroCurrencies(initialDefault),
  hasCustomCurrency: false,
  hasCustomHeroCurrencies: false,
  period: "this_month",
  isHydrated: false,
};

export const hydrateCurrencyPreferencesThunk = createAsyncThunk<
  {
    currency: string;
    defaultCurrency: string;
    heroCurrencies: [string, string, string];
    hasCustomCurrency: boolean;
    hasCustomHeroCurrencies: boolean;
  },
  VendorProfile | null
>("vendorWallet/hydrateCurrencyPrefs", async (vendor) => {
  const defaultCurrency = getDefaultCurrencyForVendor(vendor);
  const stored = await loadPersistedPrefs(vendor?.id ?? null);

  const hasCustomCurrency = Boolean(stored?.hasCustomCurrency && stored?.currency);
  const hasCustomHeroCurrencies = Boolean(
    stored?.hasCustomHeroCurrencies &&
      Array.isArray(stored?.heroCurrencies) &&
      stored.heroCurrencies.length >= 3
  );

  const currency = hasCustomCurrency
    ? normalizeCurrencyCode(stored?.currency)
    : defaultCurrency;

  const heroCurrencies = hasCustomHeroCurrencies
    ? normalizeHeroCurrencies(stored?.heroCurrencies, defaultCurrency)
    : getDefaultHeroCurrencies(defaultCurrency);

  return {
    currency,
    defaultCurrency,
    heroCurrencies,
    hasCustomCurrency,
    hasCustomHeroCurrencies,
  };
});

export const setGlobalCurrencyThunk = createAsyncThunk<
  string,
  { vendorId?: string | null; currency: string },
  { state: { vendorWallet: VendorWalletState } }
>(
  "vendorWallet/setGlobalCurrency",
  async ({ vendorId, currency }, { getState }) => {
    const nextCurrency = normalizeCurrencyCode(currency);
    const { heroCurrencies, hasCustomHeroCurrencies } = getState().vendorWallet;
    await savePersistedPrefs(vendorId, {
      currency: nextCurrency,
      heroCurrencies,
      hasCustomCurrency: true,
      hasCustomHeroCurrencies,
    });
    return nextCurrency;
  }
);

export const setHeroCurrenciesThunk = createAsyncThunk<
  [string, string, string],
  { vendorId?: string | null; heroCurrencies: [string, string, string] },
  { state: { vendorWallet: VendorWalletState } }
>(
  "vendorWallet/setHeroCurrencies",
  async ({ vendorId, heroCurrencies }, { getState }) => {
    const { currency, defaultCurrency, hasCustomCurrency } =
      getState().vendorWallet;
    const nextHero = normalizeHeroCurrencies(heroCurrencies, defaultCurrency);
    await savePersistedPrefs(vendorId, {
      currency,
      heroCurrencies: nextHero,
      hasCustomCurrency,
      hasCustomHeroCurrencies: true,
    });
    return nextHero;
  }
);

export const setHeroCurrencySlotThunk = createAsyncThunk<
  [string, string, string],
  { vendorId?: string | null; index: 0 | 1 | 2; currency: string },
  { state: { vendorWallet: VendorWalletState } }
>(
  "vendorWallet/setHeroCurrencySlot",
  async ({ vendorId, index, currency: rawCode }, { getState }) => {
    const { currency, defaultCurrency, heroCurrencies, hasCustomCurrency } =
      getState().vendorWallet;
    const nextCode = normalizeCurrencyCode(rawCode);
    const updated: [string, string, string] = [
      heroCurrencies[0],
      heroCurrencies[1],
      heroCurrencies[2],
    ];
    const existingIndex = updated.indexOf(nextCode);
    if (existingIndex !== -1 && existingIndex !== index) {
      updated[existingIndex] = updated[index];
    }
    updated[index] = nextCode;

    const normalized = normalizeHeroCurrencies(updated, defaultCurrency);
    await savePersistedPrefs(vendorId, {
      currency,
      heroCurrencies: normalized,
      hasCustomCurrency,
      hasCustomHeroCurrencies: true,
    });
    return normalized;
  }
);

export const cycleHeroCurrencyThunk = createAsyncThunk<
  string,
  { vendorId?: string | null },
  { state: { vendorWallet: VendorWalletState } }
>("vendorWallet/cycleHeroCurrency", async ({ vendorId }, { getState }) => {
  const {
    currency,
    heroCurrencies,
    hasCustomHeroCurrencies,
  } = getState().vendorWallet;
  const idx = heroCurrencies.indexOf(currency);
  const nextCurrency =
    idx === -1
      ? heroCurrencies[0]
      : heroCurrencies[(idx + 1) % heroCurrencies.length];

  await savePersistedPrefs(vendorId, {
    currency: nextCurrency,
    heroCurrencies,
    hasCustomCurrency: true,
    hasCustomHeroCurrencies,
  });
  return nextCurrency;
});

export const resetCurrencyPreferencesThunk = createAsyncThunk<
  {
    currency: string;
    defaultCurrency: string;
    heroCurrencies: [string, string, string];
  },
  { vendor?: VendorProfile | null }
>("vendorWallet/resetCurrencyPrefs", async ({ vendor }) => {
  const defaultCurrency = getDefaultCurrencyForVendor(vendor);
  const heroCurrencies = getDefaultHeroCurrencies(defaultCurrency);
  try {
    await AsyncStorage.removeItem(getCurrencyPrefsKey(vendor?.id ?? null));
  } catch {
    // ignore storage removal failure
  }
  return {
    currency: defaultCurrency,
    defaultCurrency,
    heroCurrencies,
  };
});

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
    setCurrency: (state, action: PayloadAction<string>) => {
      state.currency = normalizeCurrencyCode(action.payload);
      state.hasCustomCurrency = true;
    },
    cycleCurrency: (state) => {
      const idx = state.heroCurrencies.indexOf(state.currency);
      state.currency =
        idx === -1
          ? state.heroCurrencies[0]
          : state.heroCurrencies[(idx + 1) % state.heroCurrencies.length];
      state.hasCustomCurrency = true;
    },
    setOverviewPeriod: (state, action: PayloadAction<OverviewPeriod>) => {
      state.period = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateCurrencyPreferencesThunk.fulfilled, (state, action) => {
        state.currency = action.payload.currency;
        state.defaultCurrency = action.payload.defaultCurrency;
        state.heroCurrencies = action.payload.heroCurrencies;
        state.hasCustomCurrency = action.payload.hasCustomCurrency;
        state.hasCustomHeroCurrencies = action.payload.hasCustomHeroCurrencies;
        state.isHydrated = true;
      })
      .addCase(setGlobalCurrencyThunk.pending, (state, action) => {
        state.currency = normalizeCurrencyCode(action.meta.arg.currency);
        state.hasCustomCurrency = true;
      })
      .addCase(setGlobalCurrencyThunk.fulfilled, (state, action) => {
        state.currency = action.payload;
        state.hasCustomCurrency = true;
      })
      .addCase(setHeroCurrenciesThunk.fulfilled, (state, action) => {
        state.heroCurrencies = action.payload;
        state.hasCustomHeroCurrencies = true;
      })
      .addCase(setHeroCurrencySlotThunk.fulfilled, (state, action) => {
        state.heroCurrencies = action.payload;
        state.hasCustomHeroCurrencies = true;
      })
      .addCase(cycleHeroCurrencyThunk.fulfilled, (state, action) => {
        state.currency = action.payload;
        state.hasCustomCurrency = true;
      })
      .addCase(resetCurrencyPreferencesThunk.fulfilled, (state, action) => {
        state.currency = action.payload.currency;
        state.defaultCurrency = action.payload.defaultCurrency;
        state.heroCurrencies = action.payload.heroCurrencies;
        state.hasCustomCurrency = false;
        state.hasCustomHeroCurrencies = false;
      })
      .addCase(signOutVendorThunk.fulfilled, () => initialState);
  },
});

export const { setCurrency, cycleCurrency, setOverviewPeriod } =
  vendorWalletSlice.actions;

export default vendorWalletSlice.reducer;

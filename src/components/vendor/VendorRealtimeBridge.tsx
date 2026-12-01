import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import {
  connectVendorSocket,
  disconnectVendorSocket,
  getTopUpsIncludeAllCountriesPref,
  reconnectVendorSocketIfNeeded,
  subscribeVendorRealtime,
} from "@/services/socketClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { refreshVendorProfileThunk } from "@/store/slices/vendorAuthSlice";
import {
  fetchBankAccountsThunk,
  fetchDashboardBundleThunk,
  fetchDocumentsThunk,
  fetchTiersBundleThunk,
  fetchTopUpsBundleThunk,
  fetchWalletsThunk,
  fetchWithdrawalsBundleThunk,
} from "@/store/slices/vendorPortalSlice";
import { toApiTimeframe } from "@/store/slices/vendorWalletSlice";

type SyncDomain =
  | "dashboard"
  | "topups"
  | "withdrawals"
  | "tiers"
  | "vendor";

export function VendorRealtimeBridge() {
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const period = useAppSelector((state) => state.vendorWallet.period);

  const periodRef = useRef(period);
  useEffect(() => {
    periodRef.current = period;
  }, [period]);

  useEffect(() => {
    if (!token) {
      disconnectVendorSocket();
      return;
    }

    connectVendorSocket(token);

    const timers: Partial<Record<SyncDomain, ReturnType<typeof setTimeout>>> =
      {};

    const scheduleDomain = (domain: SyncDomain, delayMs = 220) => {
      const existing = timers[domain];
      if (existing) {
        clearTimeout(existing);
      }
      timers[domain] = setTimeout(() => {
        delete timers[domain];
        if (domain === "dashboard") {
          void dispatch(
            fetchDashboardBundleThunk({
              timeframe: toApiTimeframe(periodRef.current),
              silent: true,
            })
          );
        } else if (domain === "topups") {
          void dispatch(
            fetchTopUpsBundleThunk({
              includeAllCountries: getTopUpsIncludeAllCountriesPref(),
              silent: true,
            })
          );
        } else if (domain === "withdrawals") {
          void dispatch(fetchWithdrawalsBundleThunk({ silent: true }));
        } else if (domain === "tiers") {
          void dispatch(fetchTiersBundleThunk({ silent: true }));
        } else if (domain === "vendor") {
          void dispatch(refreshVendorProfileThunk());
          void dispatch(fetchBankAccountsThunk());
          void dispatch(fetchWalletsThunk());
          void dispatch(fetchDocumentsThunk());
        }
      }, delayMs);
    };

    const unsubscribe = subscribeVendorRealtime("all", (event) => {
      if (event === "topup:updated" || event === "confirmation:updated") {
        scheduleDomain("topups");
        scheduleDomain("dashboard");
      } else if (event === "destination:updated") {
        scheduleDomain("topups");
      } else if (event === "withdrawal:updated") {
        scheduleDomain("withdrawals");
        scheduleDomain("dashboard");
      } else if (
        event === "wallet:updated" ||
        event === "client_payment:updated" ||
        event === "queue:updated"
      ) {
        scheduleDomain("dashboard");
      } else if (event === "tier:updated") {
        scheduleDomain("tiers");
        scheduleDomain("dashboard");
      } else if (event === "vendor:updated") {
        scheduleDomain("vendor");
        scheduleDomain("dashboard");
      } else if (event === "socket:reconnected") {
        scheduleDomain("dashboard", 150);
        scheduleDomain("topups", 250);
        scheduleDomain("withdrawals", 300);
      }
    });

    let prevAppState = AppState.currentState ?? "active";
    const appStateSub = AppState.addEventListener("change", (nextAppState) => {
      if (prevAppState !== "active" && nextAppState === "active") {
        reconnectVendorSocketIfNeeded(token);
        scheduleDomain("dashboard", 150);
      }
      prevAppState = nextAppState;
    });

    return () => {
      unsubscribe();
      appStateSub.remove();
      for (const timer of Object.values(timers)) {
        if (timer) clearTimeout(timer);
      }
    };
  }, [dispatch, token]);

  return null;
}

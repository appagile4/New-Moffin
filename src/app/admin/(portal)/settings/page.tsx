"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Globe2,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserCog,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { formatDateTime } from "@/lib/apiClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { logoutThunk } from "@/store/slices/authSlice";
import {
  runMonthlyResetThunk,
  seedCatalogDestinationsThunk,
} from "@/store/slices/tiersSlice";

export default function AdminSettingsPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { admin } = useAppSelector((state) => state.auth);
  const { resettingMonthly, seedingCatalog } = useAppSelector(
    (state) => state.tiers
  );

  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const handleRunReset = async () => {
    const res = await dispatch(runMonthlyResetThunk());
    if (runMonthlyResetThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: "Monthly tier finalization and cycle evaluation executed cleanly.",
      });
    } else {
      setToast({ tone: "error", message: "Monthly cycle trigger failed." });
    }
  };

  const handleSeedCatalog = async () => {
    const res = await dispatch(seedCatalogDestinationsThunk());
    if (seedCatalogDestinationsThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: `Global catalog refreshed (${res.payload.insertedCount} country banks & wallets active).`,
      });
    } else {
      setToast({ tone: "error", message: "Catalog seed failed." });
    }
  };

  const handleLogout = async () => {
    await dispatch(logoutThunk());
    router.replace("/admin");
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {toast && (
        <ToastBanner
          tone={toast.tone}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Authenticated Profile */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#132243]/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#132243] text-white">
              <UserCog className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#132243]">
                {admin?.name || "Super Administrator"}
              </h2>
              <p className="text-xs text-slate-600">{admin?.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={admin?.isActive ? "active" : "inactive"} />
            <span className="rounded-full bg-[#2477FB]/12 px-3 py-1 text-[11px] font-semibold uppercase text-[#2477FB]">
              {admin?.role}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="glass-subtle rounded-xl p-3.5">
            <span className="text-[11px] text-slate-500">Supabase User UUID</span>
            <p className="mt-1 font-mono text-[#132243]/90 break-all">
              {admin?.supabaseUserId || "Synced"}
            </p>
          </div>
          <div className="glass-subtle rounded-xl p-3.5">
            <span className="text-[11px] text-slate-500">Last Authenticated Login</span>
            <p className="mt-1 font-mono text-[#132243]/90">
              {formatDateTime(admin?.lastLoginAt)}
            </p>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Revoke Session & Sign Out
          </button>
        </div>
      </div>

      {/* Platform Maintenance Actions */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#2477FB]" />
          <h3 className="text-sm font-bold text-[#132243]">
            SuperAdmin Maintenance Operations
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="glass-subtle rounded-xl p-4 flex flex-col justify-between gap-3">
            <div>
              <h4 className="font-bold text-[#132243]">
                Monthly Tier Cycle Evaluation
              </h4>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Closes completed monthly vendor tier trackers and recalculates
                next-cycle baselines without deleting historical audit logs.
              </p>
            </div>
            <button
              type="button"
              disabled={resettingMonthly}
              onClick={() => void handleRunReset()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2.5 font-semibold text-white hover:bg-[#1D3566] disabled:opacity-55 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${resettingMonthly ? "animate-spin" : ""}`}
              />
              {resettingMonthly ? "Running Engine..." : "Trigger Monthly Reset Engine"}
            </button>
          </div>

          <div className="glass-subtle rounded-xl p-4 flex flex-col justify-between gap-3">
            <div>
              <h4 className="font-bold text-[#132243]">
                236-Country Destinations Catalog
              </h4>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Synchronizes default global banks and mobile wallets across 236
                countries for vendor top-up allocation.
              </p>
            </div>
            <button
              type="button"
              disabled={seedingCatalog}
              onClick={() => void handleSeedCatalog()}
              className="glass-panel inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 font-semibold text-[#132243] hover:bg-white disabled:opacity-55 cursor-pointer"
            >
              {seedingCatalog ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2477FB]" />
              ) : (
                <Globe2 className="h-3.5 w-3.5 text-[#2477FB]" />
              )}
              {seedingCatalog ? "Refreshing Catalog..." : "Refresh Country Catalog"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

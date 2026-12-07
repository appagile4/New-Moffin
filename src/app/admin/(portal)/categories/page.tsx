"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import { formatINR } from "@/lib/apiClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  createTierThunk,
  deleteTierThunk,
  fetchTierAnalyticsThunk,
  fetchTiersThunk,
  updateTierThunk,
} from "@/store/slices/tiersSlice";
import type { VendorTierRecord } from "@/types/api";

export default function AdminCategoriesPage() {
  const dispatch = useAppDispatch();
  const {
    tiers,
    analytics,
    loading,
    refreshing,
    savingTier,
    pendingTierIds,
    error,
  } = useAppSelector((state) => state.tiers);

  const [groupFilter, setGroupFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTier, setEditingTier] = useState<VendorTierRecord | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const [formState, setFormState] = useState({
    name: "",
    divisionGroup: "Bronze",
    level: "",
    displayName: "",
    minTopUp: "0",
    maxTopUp: "100000",
    commissionRate: "1.0",
    orderPriority: "1",
    description: "",
  });

  useEffect(() => {
    const p1 = dispatch(fetchTiersThunk());
    const p2 = dispatch(fetchTierAnalyticsThunk());
    return () => {
      p1.abort();
      p2.abort();
    };
  }, [dispatch]);

  const handleRealtimeRefresh = useCallback(() => {
    void dispatch(fetchTiersThunk({ silent: true, force: true }));
    void dispatch(fetchTierAnalyticsThunk({ silent: true, force: true }));
  }, [dispatch]);

  useAdminRealtimeRefresh(
    ["tier:updated", "confirmation:updated", "vendor:updated"],
    handleRealtimeRefresh
  );

  const activeToast = toast ?? (error ? { tone: "error" as const, message: error } : null);

  const groups = useMemo(
    () => Array.from(new Set(tiers.map((t) => t.divisionGroup))).filter(Boolean),
    [tiers]
  );
  const filteredTiers = useMemo(
    () =>
      groupFilter === "all"
        ? tiers
        : tiers.filter((t) => t.divisionGroup === groupFilter),
    [tiers, groupFilter]
  );

  const openCreate = () => {
    setEditingTier(null);
    setFormState({
      name: "",
      divisionGroup: "Custom",
      level: "",
      displayName: "",
      minTopUp: "0",
      maxTopUp: "500000",
      commissionRate: "1.5",
      orderPriority: String(tiers.length + 1),
      description: "",
    });
    setModalOpen(true);
  };

  const openEdit = (t: VendorTierRecord) => {
    setEditingTier(t);
    setFormState({
      name: t.name,
      divisionGroup: t.divisionGroup,
      level: t.level || "",
      displayName: t.displayName,
      minTopUp: String(t.minTopUp),
      maxTopUp: String(t.maxTopUp),
      commissionRate: String(t.commissionRate),
      orderPriority: String(t.orderPriority),
      description: t.description || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      name: formState.name.trim(),
      divisionGroup: formState.divisionGroup.trim(),
      level: formState.level.trim() || undefined,
      displayName: formState.displayName.trim(),
      minTopUp: Number(formState.minTopUp),
      maxTopUp: Number(formState.maxTopUp),
      commissionRate: Number(formState.commissionRate),
      orderPriority: Number(formState.orderPriority),
      description: formState.description.trim() || undefined,
    };

    if (editingTier) {
      const res = await dispatch(updateTierThunk({ id: editingTier.id, data: payload }));
      if (updateTierThunk.fulfilled.match(res)) {
        setToast({ tone: "success", message: `Tier "${payload.displayName}" updated.` });
        setModalOpen(false);
      }
    } else {
      const res = await dispatch(createTierThunk(payload));
      if (createTierThunk.fulfilled.match(res)) {
        setToast({ tone: "success", message: `Tier "${payload.displayName}" created.` });
        setModalOpen(false);
      }
    }
  };

  const handleDelete = async (tier: VendorTierRecord) => {
    const res = await dispatch(deleteTierThunk(tier.id));
    if (deleteTierThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: `Tier "${tier.displayName}" deleted.` });
    }
  };

  return (
    <div className="space-y-5">
      {activeToast && (
        <ToastBanner
          tone={activeToast.tone}
          message={activeToast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Monthly Summary Banner */}
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-[#132243]">
            Vendor Commission Tier Matrix ({tiers.length} Levels)
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Cycle: <span className="font-semibold">{analytics?.monthLabel || "Current Month"}</span>{" "}
            · Tracked Monthly Top-Up Vol.:{" "}
            <span className="font-mono font-bold text-[#132243]">
              {formatINR(analytics?.totalMonthlyTopUp ?? 0)}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D3566]"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Commission Tier
        </button>
      </div>

      {/* Division Group Filter Pills */}
      <div className="glass-panel rounded-2xl p-3 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setGroupFilter("all")}
          className={`smooth-transition rounded-xl px-3 py-1.5 text-xs font-semibold ${
            groupFilter === "all"
              ? "bg-[#132243] text-white"
              : "text-slate-600 hover:bg-white/70"
          }`}
        >
          All Divisions ({tiers.length})
        </button>
        {groups.map((grp) => (
          <button
            key={grp}
            type="button"
            onClick={() => setGroupFilter(grp)}
            className={`smooth-transition rounded-xl px-3 py-1.5 text-xs font-semibold ${
              groupFilter === grp
                ? "bg-[#132243] text-white"
                : "text-slate-600 hover:bg-white/70"
            }`}
          >
            {grp}
          </button>
        ))}
      </div>

      {loading && tiers.length === 0 ? (
        <TableSkeleton rows={8} cols={6} />
      ) : (
        <div className="glass-panel rounded-2xl overflow-hidden">
          {refreshing && (
            <div className="border-b border-[#132243]/8 bg-white/40 px-4 py-1.5 text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" />
              Refreshing tiers...
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#132243]/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3.5 font-semibold">Priority</th>
                  <th className="px-4 py-3.5 font-semibold">Tier / Division</th>
                  <th className="px-4 py-3.5 font-semibold">Monthly Volume Band</th>
                  <th className="px-4 py-3.5 font-semibold">Commission</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {filteredTiers.map((t) => (
                  <tr key={t.id} className="hover:bg-white/45">
                    <td className="px-4 py-3.5 font-mono font-bold text-slate-600">
                      #{t.orderPriority}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#132243]">
                        {t.displayName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Group: {t.divisionGroup}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-[#132243]/90">
                      {formatINR(t.minTopUp)} — {formatINR(t.maxTopUp)}
                    </td>
                    <td className="px-4 py-3.5 font-mono font-bold text-[#2477FB]">
                      {Number(t.commissionRate).toFixed(2)}%
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={t.isActive ? "active" : "inactive"} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-white"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(pendingTierIds[t.id])}
                          onClick={() => void handleDelete(t)}
                          className="rounded-lg bg-rose-500/12 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-500/20 disabled:opacity-60 cursor-pointer inline-flex items-center"
                        >
                          {pendingTierIds[t.id] ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#132243]/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="glass-panel-elevated max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#132243]/10 pb-3">
              <h3 className="text-sm font-bold text-[#132243]">
                {editingTier ? `Edit ${editingTier.displayName}` : "Create Vendor Tier"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700">Display Name</label>
                <input
                  required
                  value={formState.displayName}
                  onChange={(e) =>
                    setFormState({ ...formState, displayName: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 text-[#132243]"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Base Name</label>
                <input
                  required
                  value={formState.name}
                  onChange={(e) =>
                    setFormState({ ...formState, name: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 text-[#132243]"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Division Group</label>
                <input
                  required
                  value={formState.divisionGroup}
                  onChange={(e) =>
                    setFormState({ ...formState, divisionGroup: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 text-[#132243]"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Priority Order</label>
                <input
                  type="number"
                  required
                  value={formState.orderPriority}
                  onChange={(e) =>
                    setFormState({ ...formState, orderPriority: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono text-[#132243]"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Min Top-Up (₹)</label>
                <input
                  type="number"
                  required
                  value={formState.minTopUp}
                  onChange={(e) =>
                    setFormState({ ...formState, minTopUp: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono text-[#132243]"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Max Top-Up (₹)</label>
                <input
                  type="number"
                  required
                  value={formState.maxTopUp}
                  onChange={(e) =>
                    setFormState({ ...formState, maxTopUp: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono text-[#132243]"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700">
                Commission Rate (%)
              </label>
              <input
                type="number"
                step="0.05"
                required
                value={formState.commissionRate}
                onChange={(e) =>
                  setFormState({ ...formState, commissionRate: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono text-[#132243]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="glass-subtle rounded-xl px-4 py-2 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTier}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2 font-semibold text-white hover:bg-[#1D3566] disabled:opacity-50 cursor-pointer"
              >
                {savingTier ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {savingTier ? "Saving..." : editingTier ? "Update Tier" : "Create Tier"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import {
  downloadSupportAnalyticsCsv,
  supportRequest,
} from "@/lib/supportClient";
import type { SupportAnalyticsResponse } from "@/types/support";

export default function AdminSupportAnalyticsPage() {
  const [range, setRange] = useState<"today" | "7d" | "30d">("30d");
  const [data, setData] = useState<SupportAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await supportRequest<SupportAnalyticsResponse>(
        `/support/analytics?range=${range}`,
        { actor: "admin" }
      );
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadAnalytics();
    }, 0);
    return () => clearTimeout(t);
  }, [loadAnalytics]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadSupportAnalyticsCsv({ range }, "admin");
    } finally {
      setExporting(false);
    }
  };

  const s = data?.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#132243]/10 bg-white px-5 py-4">
        <div>
          <h2 className="text-sm font-bold text-[#132243]">
            Support SLA, Dispute Resolution &amp; Team Performance Analytics
          </h2>
          <p className="text-xs text-slate-500">
            Real-time metrics computed directly from ticket response timestamps, financial confirmations, and CSAT scores.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {(["today", "7d", "30d"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded-xl px-3 py-2 font-semibold uppercase ${
                range === r
                  ? "bg-[#132243] text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-[#76AFF7]/10"
              }`}
            >
              {r === "today" ? "Today" : r}
            </button>
          ))}

          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-[#76AFF7]/10"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2477FB] px-3.5 py-2 font-semibold text-white hover:bg-[#1B66E0] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? "Exporting..." : "Export CSV"}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: "Total Complaints", value: s?.totalComplaints ?? 0 },
          { label: "Unresolved Queue", value: s?.unresolvedComplaints ?? 0 },
          { label: "Avg 1st Response", value: `${s?.avgFirstResponseMinutes ?? 0}m` },
          { label: "Avg Resolution", value: `${s?.avgResolutionMinutes ?? 0}m` },
          { label: "Escalation Rate", value: `${s?.escalationRatePercent ?? 0}%` },
          { label: "Dispute Resolution", value: `${s?.financialDisputeResolutionMinutes ?? 0}m` },
          { label: "Confirm Delay Avg", value: `${s?.paymentConfirmationDelayMinutes ?? 0}m` },
          { label: "Reopened Cases", value: s?.reopenedComplaints ?? 0 },
          { label: "Customer CSAT", value: `${s?.customerSatisfaction ?? 0} / 5` },
          { label: "Vendor CSAT", value: `${s?.vendorSatisfaction ?? 0} / 5` },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-[#132243]/10 bg-white p-4"
          >
            <p className="text-[11px] font-semibold text-slate-500">{item.label}</p>
            <p className="mt-1.5 text-xl font-bold tabular-nums text-[#132243]">
              {loading ? "—" : item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="rounded-2xl border border-[#132243]/10 bg-white p-5 lg:col-span-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 pb-3 border-b border-slate-100">
            Complaints by Category
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            {(data?.complaintsByCategory || []).length === 0 ? (
              <p className="py-6 text-center text-slate-400">No ticket data in range.</p>
            ) : (
              data?.complaintsByCategory.map((c) => (
                <div
                  key={c.category}
                  className="flex items-center justify-between rounded-xl bg-[#132243]/[0.03] px-3 py-2"
                >
                  <span className="font-medium text-[#132243]/90">
                    {c.category.replace(/_/g, " ")}
                  </span>
                  <span className="font-bold tabular-nums text-[#2477FB]">
                    {c.count}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-[#132243]/10 bg-white p-5 lg:col-span-7 overflow-hidden">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 pb-3 border-b border-slate-100">
            Support Staff Performance Leaderboard
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 pr-3">Agent</th>
                  <th className="py-2 pr-3">Department</th>
                  <th className="py-2 pr-3">Assigned</th>
                  <th className="py-2 pr-3">Resolved</th>
                  <th className="py-2 pr-3">Open</th>
                  <th className="py-2">1st Resp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.staffPerformance || []).map((st) => (
                  <tr key={st.staffId}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-[#132243]">{st.name}</p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {st.staffCode}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">{st.department}</td>
                    <td className="py-2.5 pr-3 font-bold tabular-nums">{st.assigned}</td>
                    <td className="py-2.5 pr-3 font-bold tabular-nums text-emerald-700">
                      {st.resolved}
                    </td>
                    <td className="py-2.5 pr-3 font-bold tabular-nums text-amber-700">
                      {st.openWorkload}
                    </td>
                    <td className="py-2.5 tabular-nums text-slate-700">
                      {st.avgFirstResponseMinutes}m
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

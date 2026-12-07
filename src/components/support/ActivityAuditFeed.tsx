"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { formatDateTime } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import type { SupportActorMode } from "@/types/support";

interface ActivityLogRow {
  id: string;
  source: string;
  timestamp: string;
  eventType: string;
  summary: string;
  actorRole: string;
  actorName?: string | null;
  entityType: string;
  entityId: string;
  vendorName?: string | null;
}

export function ActivityAuditFeed({
  actorMode = "support_staff",
}: {
  actorMode?: SupportActorMode;
}) {
  const [logs, setLogs] = useState<ActivityLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [source, setSource] = useState("all");
  const [search, setSearch] = useState("");

  const loadLogs = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (source !== "all") qs.set("source", source);
      if (search.trim()) qs.set("search", search.trim());
      qs.set("limit", "60");

      const res = await supportRequest<{ logs: ActivityLogRow[] }>(
        `/support/activity-logs?${qs.toString()}`,
        { actor: actorMode }
      );
      setLogs(res.logs);
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load activity logs.");
    } finally {
      setLoading(false);
    }
  }, [actorMode, search, source]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadLogs();
    }, 0);
    return () => clearTimeout(t);
  }, [loadLogs]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#132243]/10 bg-white p-4">
        <div className="relative min-w-[230px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter events, references, notes..."
            className="w-full rounded-xl border border-slate-200 bg-[#132243]/[0.03] py-2 pr-3 pl-8 text-xs focus:border-[#2477FB] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium"
          >
            <option value="all">All Event Streams</option>
            <option value="vendor">Vendor Activity Logs</option>
            <option value="financial">Financial Audit Logs</option>
            <option value="tickets">Ticket Lifecycle Logs</option>
          </select>

          <button
            type="button"
            onClick={() => void loadLogs()}
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-[#76AFF7]/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-[#132243]/10 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#132243]/[0.025] text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Stream</th>
                <th className="px-4 py-3">Event Type</th>
                <th className="px-4 py-3">Summary</th>
                <th className="px-4 py-3">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                    Loading audit logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                    No audit records found.
                  </td>
                </tr>
              ) : (
                logs.map((row) => (
                  <tr key={row.id} className="hover:bg-[#76AFF7]/10">
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatDateTime(row.timestamp)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          row.source === "FINANCIAL_AUDIT"
                            ? "bg-emerald-100 text-emerald-800"
                            : row.source === "TICKET_HISTORY"
                              ? "bg-[#76AFF7]/25 text-[#2477FB]"
                              : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {row.source}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#132243]/90">
                      {row.eventType}
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-md">
                      {row.summary}
                      {row.vendorName && (
                        <span className="ml-1.5 text-[11px] text-slate-400">
                          ({row.vendorName})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {row.actorName || row.actorRole}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

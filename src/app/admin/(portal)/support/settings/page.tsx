"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { supportRequest } from "@/lib/supportClient";
import type { SupportSLAItem, SupportSettingsRecord } from "@/types/support";

export default function AdminSupportSettingsPage() {
  const [settings, setSettings] = useState<SupportSettingsRecord | null>(null);
  const [slas, setSlas] = useState<SupportSLAItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null
  );

  useEffect(() => {
    supportRequest<{ settings: SupportSettingsRecord; slas: SupportSLAItem[] }>(
      "/admin/support/settings",
      { actor: "admin" }
    )
      .then((res) => {
        setSettings(res.settings);
        setSlas(res.slas);
      })
      .catch((err) =>
        setMsg({
          tone: "err",
          text: err instanceof Error ? err.message : "Failed to load settings.",
        })
      )
      .finally(() => setLoading(false));
  }, []);

  const handleSlaChange = (
    priority: string,
    field: "firstResponseMinutes" | "resolutionMinutes" | "escalationAfterMinutes",
    value: number
  ) => {
    setSlas((prev) =>
      prev.map((row) =>
        row.priority === priority ? { ...row, [field]: value } : row
      )
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await supportRequest<{
        settings: SupportSettingsRecord;
        slas: SupportSLAItem[];
      }>("/admin/support/settings", {
        actor: "admin",
        method: "PATCH",
        body: {
          autoAssignEnabled: settings.autoAssignEnabled,
          autoAssignStrategy: settings.autoAssignStrategy,
          requireMfaForStaff: settings.requireMfaForStaff,
          maxAttachmentBytes: settings.maxAttachmentBytes,
          allowStaffReopenTickets: settings.allowStaffReopenTickets,
          escalationNotifySuperAdmin: settings.escalationNotifySuperAdmin,
          slas,
        },
      });
      setSettings(res.settings);
      setSlas(res.slas);
      setMsg({ tone: "ok", text: "Support configuration & SLA thresholds updated." });
    } catch (err) {
      setMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to save settings.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
        Loading SLA policies &amp; routing settings...
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-[#132243]/10 bg-white px-5 py-4">
        <div>
          <h2 className="text-sm font-bold text-[#132243]">
            Support Automation, Security &amp; SLA Thresholds
          </h2>
          <p className="text-xs text-slate-500">
            Configure ticket auto-assignment strategy, staff MFA enforcement, attachment caps, and priority SLA targets.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3566] disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Saving..." : "Save Configuration"}
        </button>
      </div>

      {msg && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            msg.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 text-xs">
        <section className="rounded-2xl border border-[#132243]/10 bg-white p-5 space-y-4 lg:col-span-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-100 pb-2">
            Routing &amp; Security Policy
          </h3>

          <label className="flex items-center justify-between rounded-xl border border-slate-100 p-3 cursor-pointer">
            <div>
              <p className="font-semibold text-[#132243]">Enable Auto-Assignment</p>
              <p className="text-[11px] text-slate-500">
                Route incoming complaints to available agents automatically.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoAssignEnabled}
              onChange={(e) =>
                setSettings({ ...settings, autoAssignEnabled: e.target.checked })
              }
              className="rounded border-slate-300"
            />
          </label>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Auto-Assign Strategy
            </label>
            <select
              value={settings.autoAssignStrategy}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  autoAssignStrategy: e.target.value as SupportSettingsRecord["autoAssignStrategy"],
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            >
              <option value="LEAST_LOADED">Least Loaded Active Queue</option>
              <option value="ROUND_ROBIN">Round Robin</option>
              <option value="CATEGORY_MATCH">Category / Department Match</option>
            </select>
          </div>

          <label className="flex items-center justify-between rounded-xl border border-slate-100 p-3 cursor-pointer">
            <div>
              <p className="font-semibold text-[#132243]">Enforce MFA OTP for Staff</p>
              <p className="text-[11px] text-slate-500">
                Require email verification OTP for every support staff login.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.requireMfaForStaff}
              onChange={(e) =>
                setSettings({ ...settings, requireMfaForStaff: e.target.checked })
              }
              className="rounded border-slate-300"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-slate-100 p-3 cursor-pointer">
            <div>
              <p className="font-semibold text-[#132243]">Allow Reopening Closed Tickets</p>
              <p className="text-[11px] text-slate-500">
                Permit specialists to reopen resolved tickets if issue recurs.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.allowStaffReopenTickets}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  allowStaffReopenTickets: e.target.checked,
                })
              }
              className="rounded border-slate-300"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-slate-100 p-3 cursor-pointer">
            <div>
              <p className="font-semibold text-[#132243]">Notify SuperAdmin on Escalations</p>
              <p className="text-[11px] text-slate-500">
                Push immediate alert whenever any ticket escalates.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.escalationNotifySuperAdmin}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  escalationNotifySuperAdmin: e.target.checked,
                })
              }
              className="rounded border-slate-300"
            />
          </label>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Max Attachment Size (MB)
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={Math.round((settings.maxAttachmentBytes || 15728640) / (1024 * 1024))}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  maxAttachmentBytes:
                    Math.max(1, Math.min(50, Number(e.target.value) || 15)) *
                    1024 *
                    1024,
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </div>
        </section>

        <section className="rounded-2xl border border-[#132243]/10 bg-white p-5 lg:col-span-7">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-100 pb-2">
            Priority SLA Targets (Minutes)
          </h3>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Priority</th>
                  <th className="py-2 pr-3">1st Response (min)</th>
                  <th className="py-2 pr-3">Resolution Target (min)</th>
                  <th className="py-2">Auto Escalate After (min)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {slas.map((row) => (
                  <tr key={row.id}>
                    <td className="py-3 pr-3 font-bold text-[#132243]">
                      {row.priority}
                    </td>
                    <td className="py-3 pr-3">
                      <input
                        type="number"
                        min={5}
                        value={row.firstResponseMinutes}
                        onChange={(e) =>
                          handleSlaChange(
                            row.priority,
                            "firstResponseMinutes",
                            Number(e.target.value) || 5
                          )
                        }
                        className="w-24 rounded-xl border border-slate-200 px-2.5 py-1.5 tabular-nums"
                      />
                    </td>
                    <td className="py-3 pr-3">
                      <input
                        type="number"
                        min={15}
                        value={row.resolutionMinutes}
                        onChange={(e) =>
                          handleSlaChange(
                            row.priority,
                            "resolutionMinutes",
                            Number(e.target.value) || 15
                          )
                        }
                        className="w-24 rounded-xl border border-slate-200 px-2.5 py-1.5 tabular-nums"
                      />
                    </td>
                    <td className="py-3">
                      <input
                        type="number"
                        min={10}
                        value={row.escalationAfterMinutes}
                        onChange={(e) =>
                          handleSlaChange(
                            row.priority,
                            "escalationAfterMinutes",
                            Number(e.target.value) || 10
                          )
                        }
                        className="w-24 rounded-xl border border-slate-200 px-2.5 py-1.5 tabular-nums"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </form>
  );
}

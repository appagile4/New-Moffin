"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  KeyRound,
  Save,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { formatDateTime } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type {
  SupportDepartment,
  SupportPermissionItem,
  SupportRole,
  SupportStaffRecord,
  SupportStaffStatus,
} from "@/types/support";

export default function AdminSupportStaffDetailPage() {
  const params = useParams<{ id: string }>();

  const [staff, setStaff] = useState<SupportStaffRecord | null>(null);
  const [departments, setDepartments] = useState<SupportDepartment[]>([]);
  const [roles, setRoles] = useState<SupportRole[]>([]);
  const [catalogPerms, setCatalogPerms] = useState<SupportPermissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null
  );

  const [name, setName] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [maxConcurrentTickets, setMaxConcurrentTickets] = useState(25);
  const [effectivePerms, setEffectivePerms] = useState<Set<string>>(new Set());

  const [statusReason, setStatusReason] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const loadDetail = useCallback(async () => {
    try {
      const [detailRes, catRes] = await Promise.all([
        supportRequest<{
          staff: SupportStaffRecord;
          effectivePermissions: string[];
        }>(`/admin/support/staff/${params.id}`, { actor: "admin" }),
        supportRequest<{
          departments: SupportDepartment[];
          roles: SupportRole[];
          permissions: SupportPermissionItem[];
        }>("/admin/support/rbac-catalog", { actor: "admin" }),
      ]);

      setStaff(detailRes.staff);
      setName(detailRes.staff.name);
      setDepartmentId(detailRes.staff.departmentId || "");
      setRoleId(detailRes.staff.roleId || "");
      setMfaEnabled(detailRes.staff.mfaEnabled);
      setMaxConcurrentTickets(detailRes.staff.maxConcurrentTickets);
      setEffectivePerms(new Set(detailRes.effectivePermissions || []));

      setDepartments(catRes.departments);
      setRoles(catRes.roles);
      setCatalogPerms(catRes.permissions);
    } catch (err) {
      setMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to load staff member.",
      });
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadDetail();
    }, 0);
    return () => clearTimeout(t);
  }, [loadDetail]);

  const handleSaveProfileAndPermissions = async () => {
    if (!staff) return;
    setSaving(true);
    setMsg(null);
    try {
      await supportRequest(`/admin/support/staff/${staff.id}`, {
        actor: "admin",
        method: "PATCH",
        body: {
          name: name.trim(),
          departmentId: departmentId || null,
          roleId: roleId || null,
          mfaEnabled,
          maxConcurrentTickets,
        },
      });

      const rolePerms = new Set(
        (roles.find((r) => r.id === roleId)?.permissions || []).map(
          (p) => p.permission.key
        )
      );
      const grantKeys = Array.from(effectivePerms).filter((k) => !rolePerms.has(k));
      const revokeKeys = Array.from(rolePerms).filter((k) => !effectivePerms.has(k));

      await supportRequest(`/admin/support/staff/${staff.id}/permissions`, {
        actor: "admin",
        method: "PUT",
        body: { roleId: roleId || null, grantKeys, revokeKeys },
      });

      await loadDetail();
      setMsg({
        tone: "ok",
        text: "Staff profile and RBAC permissions saved (pushed live to agent socket).",
      });
    } catch (err) {
      setMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to save changes.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (nextStatus: SupportStaffStatus) => {
    if (!staff) return;
    if (nextStatus !== "ACTIVE" && !statusReason.trim()) {
      setMsg({
        tone: "err",
        text: "Provide a reason before suspending or deactivating an agent.",
      });
      return;
    }
    try {
      await supportRequest(`/admin/support/staff/${staff.id}/status`, {
        actor: "admin",
        method: "PATCH",
        body: { status: nextStatus, reason: statusReason.trim() || "Restored by SuperAdmin" },
      });
      setStatusReason("");
      await loadDetail();
      setMsg({
        tone: "ok",
        text: `Agent status updated to ${nextStatus} (active sockets updated).`,
      });
    } catch (err) {
      setMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Status update failed.",
      });
    }
  };

  const handleResetPassword = async () => {
    if (!staff || newPassword.length < 8) return;
    try {
      await supportRequest(`/admin/support/staff/${staff.id}/reset-password`, {
        actor: "admin",
        method: "POST",
        body: { newPassword },
      });
      setNewPassword("");
      setMsg({ tone: "ok", text: "Password reset completed." });
    } catch (err) {
      setMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Password reset failed.",
      });
    }
  };

  if (loading || !staff) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
        {loading ? "Loading specialist record..." : msg?.text || "Not found."}
      </div>
    );
  }

  const categories = Array.from(new Set(catalogPerms.map((p) => p.category)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/support/staff"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Team
        </Link>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveProfileAndPermissions()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3566] disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Saving..." : "Save Profile & Permissions"}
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
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#132243]">{staff.name}</h2>
                <p className="font-mono text-[11px] text-[#2477FB]">
                  {staff.staffCode} • {staff.email}
                </p>
              </div>
              <StatusBadge status={staff.status} />
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Max Tickets</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={maxConcurrentTickets}
                  onChange={(e) =>
                    setMaxConcurrentTickets(Number(e.target.value) || 25)
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Department</label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Base Role</label>
                <select
                  value={roleId}
                  onChange={(e) => {
                    const nextRoleId = e.target.value;
                    setRoleId(nextRoleId);
                    const matched = roles.find((r) => r.id === nextRoleId);
                    if (matched?.permissions) {
                      setEffectivePerms(
                        new Set(matched.permissions.map((p) => p.permission.key))
                      );
                    }
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={mfaEnabled}
                onChange={(e) => setMfaEnabled(e.target.checked)}
                className="rounded border-slate-300"
              />
              Require Email OTP MFA on Login
            </label>

            <p className="text-[11px] text-slate-400">
              Last Login: {formatDateTime(staff.lastLoginAt)}
            </p>
          </div>

          <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 space-y-3">
            <h3 className="flex items-center gap-1.5 font-bold text-[#132243]">
              <ShieldAlert className="h-4 w-4 text-rose-600" />
              Account Status &amp; Immediate Suspension
            </h3>
            <input
              type="text"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="Reason for suspension / deactivation..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleStatusChange("ACTIVE")}
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Activate
              </button>
              <button
                type="button"
                onClick={() => void handleStatusChange("INACTIVE")}
                className="rounded-xl border border-slate-200 bg-[#132243]/[0.03] px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
              >
                Deactivate
              </button>
              <button
                type="button"
                onClick={() => void handleStatusChange("SUSPENDED")}
                className="rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700"
              >
                Suspend &amp; Disconnect
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 space-y-3">
            <h3 className="flex items-center gap-1.5 font-bold text-[#132243]">
              <KeyRound className="h-4 w-4 text-slate-600" />
              Reset Staff Password
            </h3>
            <div className="flex gap-2">
              <input
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2"
              />
              <button
                type="button"
                disabled={newPassword.length < 8}
                onClick={() => void handleResetPassword()}
                className="rounded-xl bg-[#132243] px-4 py-2 font-semibold text-white disabled:opacity-40"
              >
                Reset
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#132243]">
              <ShieldCheck className="h-4 w-4 text-[#2477FB]" />
              Effective Permission Overrides ({effectivePerms.size})
            </h3>
          </div>

          <div className="mt-4 max-h-[68vh] space-y-5 overflow-y-auto pr-2">
            {categories.map((cat) => (
              <div key={cat}>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {cat.replace(/_/g, " ")}
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {catalogPerms
                    .filter((p) => p.category === cat)
                    .map((p) => {
                      const checked = effectivePerms.has(p.key);
                      return (
                        <label
                          key={p.key}
                          className={`flex items-start gap-2 rounded-xl border p-2.5 cursor-pointer transition ${
                            checked
                              ? "border-[#76AFF7]/60 bg-[#76AFF7]/12"
                              : "border-slate-200 hover:bg-[#76AFF7]/10"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setEffectivePerms((prev) => {
                                const next = new Set(prev);
                                if (next.has(p.key)) next.delete(p.key);
                                else next.add(p.key);
                                return next;
                              })
                            }
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#132243]">
                              {p.label}
                              {p.isSensitive && (
                                <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">
                                  SENSITIVE
                                </span>
                              )}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400">
                              {p.key}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { supportRequest } from "@/lib/supportClient";
import type {
  SupportPermissionItem,
  SupportRole,
  SupportStaffRecord,
} from "@/types/support";

export default function AdminSupportPermissionsPage() {
  const [roles, setRoles] = useState<SupportRole[]>([]);
  const [permissions, setPermissions] = useState<SupportPermissionItem[]>([]);
  const [staff, setStaff] = useState<SupportStaffRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeStaffId, setActiveStaffId] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [catRes, staffRes] = await Promise.all([
        supportRequest<{
          roles: SupportRole[];
          permissions: SupportPermissionItem[];
        }>("/admin/support/rbac-catalog", { actor: "admin" }),
        supportRequest<{ staff: SupportStaffRecord[] }>(
          "/admin/support/staff?limit=50",
          { actor: "admin" }
        ),
      ]);
      setRoles(catRes.roles);
      setPermissions(catRes.permissions);
      setStaff(staffRes.staff);
      if (!activeStaffId && staffRes.staff[0]) {
        setActiveStaffId(staffRes.staff[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [activeStaffId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedStaff = staff.find((s) => s.id === activeStaffId) || null;

  const toggleStaffPermission = async (key: string) => {
    if (!selectedStaff) return;
    setSavingId(key);
    setStatusMsg("");

    const currentSet = new Set(selectedStaff.effectivePermissions || []);
    if (currentSet.has(key)) currentSet.delete(key);
    else currentSet.add(key);

    const rolePerms = new Set(
      (
        roles.find((r) => r.id === selectedStaff.roleId)?.permissions || []
      ).map((p) => p.permission.key)
    );
    const grantKeys = Array.from(currentSet).filter((k) => !rolePerms.has(k));
    const revokeKeys = Array.from(rolePerms).filter((k) => !currentSet.has(k));

    try {
      await supportRequest(`/admin/support/staff/${selectedStaff.id}/permissions`, {
        actor: "admin",
        method: "PUT",
        body: {
          roleId: selectedStaff.roleId || null,
          grantKeys,
          revokeKeys,
        },
      });
      await loadAll();
      setStatusMsg(
        `Updated permission '${key}' for ${selectedStaff.name}. Changes are active immediately.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Permission update failed.");
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
        Loading 36-permission RBAC matrix...
      </div>
    );
  }

  const categories = Array.from(new Set(permissions.map((p) => p.category)));
  const activePerms = new Set(selectedStaff?.effectivePermissions || []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#132243]/10 bg-white px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#132243]">
            <ShieldCheck className="h-4 w-4 text-[#2477FB]" />
            Granular Support Staff Permission Matrix ({permissions.length} controls)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Select a support agent below to toggle permissions in real time across Customer, Vendor, Financial, Ticket, and Admin categories.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={activeStaffId}
            onChange={(e) => setActiveStaffId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-[#132243]/[0.03] px-3 py-2 font-semibold text-[#132243]/90"
          >
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.staffCode}) — {s.role?.name || "Custom"}
              </option>
            ))}
          </select>

          {selectedStaff && (
            <Link
              href={`/admin/support/staff/${selectedStaff.id}`}
              className="rounded-xl border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
            >
              Full Staff Profile
            </Link>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-[#76AFF7]/60 bg-[#76AFF7]/15 px-4 py-2.5 text-xs font-medium text-[#132243]">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {categories.map((cat) => (
          <section
            key={cat}
            className="rounded-2xl border border-[#132243]/10 bg-white p-5 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-100 pb-2">
              {cat.replace(/_/g, " ")}
            </h3>

            <div className="space-y-2 text-xs">
              {permissions
                .filter((p) => p.category === cat)
                .map((p) => {
                  const granted = activePerms.has(p.key);
                  const busy = savingId === p.key;
                  return (
                    <div
                      key={p.key}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                        granted
                          ? "border-[#76AFF7]/60 bg-[#76AFF7]/12"
                          : "border-slate-100 bg-[#132243]/[0.025]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#132243]">
                          {p.label}
                          {p.isSensitive && (
                            <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                              SENSITIVE
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {p.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={!selectedStaff || busy}
                        onClick={() => void toggleStaffPermission(p.key)}
                        className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                          granted
                            ? "bg-[#132243] text-white hover:bg-slate-700"
                            : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                        } disabled:opacity-40`}
                      >
                        {busy ? "..." : granted ? "Enabled" : "Grant"}
                      </button>
                    </div>
                  );
                })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

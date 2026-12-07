"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Search, ShieldCheck, UserPlus } from "lucide-react";
import { supportRequest } from "@/lib/supportClient";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { SupportDepartment, SupportStaffRecord } from "@/types/support";

export default function AdminSupportStaffListPage() {
  const [staff, setStaff] = useState<SupportStaffRecord[]>([]);
  const [departments, setDepartments] = useState<SupportDepartment[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [errorMsg, setErrorMsg] = useState("");

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (deptFilter !== "all") qs.set("departmentId", deptFilter);
      if (statusFilter !== "all") qs.set("status", statusFilter);

      const [staffRes, catRes] = await Promise.all([
        supportRequest<{ staff: SupportStaffRecord[] }>(
          `/admin/support/staff?${qs.toString()}`,
          { actor: "admin" }
        ),
        supportRequest<{ departments: SupportDepartment[] }>(
          "/admin/support/rbac-catalog",
          { actor: "admin" }
        ),
      ]);
      setStaff(staffRes.staff);
      setDepartments(catRes.departments);
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load support staff."
      );
    } finally {
      setLoading(false);
    }
  }, [deptFilter, search, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#132243]/10 bg-white p-4">
        <div className="relative min-w-[230px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, staff code..."
            className="w-full rounded-xl border border-slate-200 bg-[#132243]/[0.03] py-2 pr-3 pl-8 text-xs focus:border-[#2477FB] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2"
          >
            <option value="all">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="SUSPENDED">Suspended</option>
          </select>

          <Link
            href="/admin/support/staff/create"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-3.5 py-2 font-semibold text-white hover:bg-[#1D3566]"
          >
            <UserPlus className="h-3.5 w-3.5" />
            New Support Agent
          </Link>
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
                <th className="px-4 py-3">Staff Agent</th>
                <th className="px-4 py-3">Department &amp; Role</th>
                <th className="px-4 py-3">Presence</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Workload</th>
                <th className="px-4 py-3">Permissions</th>
                <th className="px-4 py-3 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Loading support staff accounts...
                  </td>
                </tr>
              ) : staff.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No support staff accounts found. Create one to get started.
                  </td>
                </tr>
              ) : (
                staff.map((s) => (
                  <tr key={s.id} className="hover:bg-[#76AFF7]/10">
                    <td className="px-4 py-3.5">
                      <p className="font-bold text-[#132243]">{s.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {s.email} •{" "}
                        <span className="font-mono font-semibold text-[#2477FB]">
                          {s.staffCode}
                        </span>
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#132243]/90">
                        {s.department?.name || "Unassigned"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {s.role?.name || "Custom Role"}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={s.availabilityStatus} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-slate-700">
                      {s._count?.assignedTickets ?? 0} tickets •{" "}
                      {s._count?.assignedConversations ?? 0} chats
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#76AFF7]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#2477FB]">
                        <ShieldCheck className="h-3 w-3" />
                        {s.effectivePermissions?.length ?? 0} perms
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/admin/support/staff/${s.id}`}
                        className="rounded-lg bg-[#132243] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D3566]"
                      >
                        Edit &amp; RBAC
                      </Link>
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

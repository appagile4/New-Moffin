"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ShieldCheck, UserPlus } from "lucide-react";
import { supportRequest } from "@/lib/supportClient";
import type {
  SupportDepartment,
  SupportPermissionItem,
  SupportRole,
} from "@/types/support";

export default function AdminCreateSupportStaffPage() {
  const router = useRouter();

  const [departments, setDepartments] = useState<SupportDepartment[]>([]);
  const [roles, setRoles] = useState<SupportRole[]>([]);
  const [permissions, setPermissions] = useState<SupportPermissionItem[]>([]);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [staffCode, setStaffCode] = useState("");
  const [password, setPassword] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [maxConcurrentTickets, setMaxConcurrentTickets] = useState(25);
  const [selectedPermKeys, setSelectedPermKeys] = useState<Set<string>>(
    new Set()
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    supportRequest<{
      departments: SupportDepartment[];
      roles: SupportRole[];
      permissions: SupportPermissionItem[];
    }>("/admin/support/rbac-catalog", { actor: "admin" })
      .then((res) => {
        setDepartments(res.departments);
        setRoles(res.roles);
        setPermissions(res.permissions);
        if (res.departments[0]) setDepartmentId(res.departments[0].id);
        if (res.roles[0]) {
          setRoleId(res.roles[0].id);
          const keys = (res.roles[0].permissions || []).map((p) => p.permission.key);
          setSelectedPermKeys(new Set(keys));
        }
      })
      .catch((err) =>
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to load RBAC catalog."
        )
      );
  }, []);

  const handleRoleChange = (nextRoleId: string) => {
    setRoleId(nextRoleId);
    const matched = roles.find((r) => r.id === nextRoleId);
    if (matched?.permissions) {
      setSelectedPermKeys(new Set(matched.permissions.map((p) => p.permission.key)));
    }
  };

  const togglePerm = (key: string) => {
    setSelectedPermKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await supportRequest<{ id?: string; staff?: { id: string } }>(
        "/admin/support/staff",
        {
          actor: "admin",
          method: "POST",
          body: {
            name: name.trim(),
            email: email.trim(),
            staffCode: staffCode.trim() || undefined,
            password,
            departmentId: departmentId || undefined,
            roleId: roleId || undefined,
            mfaEnabled,
            maxConcurrentTickets,
            permissionKeys: Array.from(selectedPermKeys),
          },
        }
      );
      const createdId = res.staff?.id || res.id;
      router.push(
        createdId ? `/admin/support/staff/${createdId}` : "/admin/support/staff"
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to create support specialist."
      );
      setSubmitting(false);
    }
  };

  const categories = Array.from(new Set(permissions.map((p) => p.category)));

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href="/admin/support/staff"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Staff List
        </Link>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3566] disabled:opacity-50"
        >
          <UserPlus className="h-3.5 w-3.5" />
          {submitting ? "Provisioning..." : "Create Support Staff Account"}
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 text-xs">
        <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 space-y-3 lg:col-span-5">
          <h2 className="text-sm font-bold text-[#132243]">
            Identity &amp; Role Assignment
          </h2>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Full Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
              placeholder="e.g. Aarav Sharma"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Work Email *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
              placeholder="aarav.support@mofinn.com"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Staff Code (optional)
              </label>
              <input
                type="text"
                value={staffCode}
                onChange={(e) => setStaffCode(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
                placeholder="Auto-generated"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Initial Password *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
                placeholder="Min 8 chars"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Department
              </label>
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
              <label className="mb-1 block font-semibold text-slate-700">
                Template Role
              </label>
              <select
                value={roleId}
                onChange={(e) => handleRoleChange(e.target.value)}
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

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Max Concurrent Tickets
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={maxConcurrentTickets}
                onChange={(e) => setMaxConcurrentTickets(Number(e.target.value) || 25)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <label className="mt-5 flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={mfaEnabled}
                onChange={(e) => setMfaEnabled(e.target.checked)}
                className="rounded border-slate-300"
              />
              Require Email OTP MFA
            </label>
          </div>
        </div>

        <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#132243]">
              <ShieldCheck className="h-4 w-4 text-[#2477FB]" />
              Granular RBAC Permission Matrix ({selectedPermKeys.size} selected)
            </h3>
          </div>

          <div className="mt-4 max-h-[60vh] space-y-5 overflow-y-auto pr-2">
            {categories.map((cat) => (
              <div key={cat}>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {cat.replace(/_/g, " ")}
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {permissions
                    .filter((p) => p.category === cat)
                    .map((p) => (
                      <label
                        key={p.key}
                        className={`flex items-start gap-2 rounded-xl border p-2.5 cursor-pointer transition ${
                          selectedPermKeys.has(p.key)
                            ? "border-[#76AFF7]/60 bg-[#76AFF7]/12"
                            : "border-slate-200 hover:bg-[#76AFF7]/10"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedPermKeys.has(p.key)}
                          onChange={() => togglePerm(p.key)}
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
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </form>
  );
}

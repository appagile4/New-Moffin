"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { formatDateTime } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import { useSupportAuth } from "@/components/support/SupportShell";

export default function SupportStaffProfilePage() {
  const { staff, permissions } = useSupportAuth();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await supportRequest("/support/auth/password", {
        actor: "support_staff",
        method: "PATCH",
        body: { currentPassword, newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      setStatusMsg({ tone: "ok", text: "Password updated successfully." });
    } catch (err) {
      setStatusMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to update password.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (!staff) return null;

  const permList = Array.from(permissions).sort();

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5 text-xs">
        <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#132243]">
            Staff Account Summary
          </h2>
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex justify-between">
              <span className="text-slate-500">Staff Code</span>
              <span className="font-mono font-bold text-[#2477FB]">
                {staff.staffCode}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Full Name</span>
              <span className="font-semibold text-[#132243]">{staff.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Work Email</span>
              <span className="text-[#132243]/90">{staff.email}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Department</span>
              <span className="font-medium text-[#132243]/90">
                {staff.department?.name || "Unassigned"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Assigned Role</span>
              <span className="font-medium text-[#132243]/90">
                {staff.role?.name || "Custom Permissions"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">MFA Challenge</span>
              <span className="font-semibold text-[#132243]/90">
                {staff.mfaEnabled ? "Enabled (Email OTP)" : "Password Only"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Last Login</span>
              <span className="text-slate-600">{formatDateTime(staff.lastLoginAt)}</span>
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => void handlePasswordChange(e)}
          className="rounded-2xl border border-[#132243]/10 bg-white p-5 space-y-3"
        >
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#132243]">
            <KeyRound className="h-4 w-4 text-slate-600" />
            Change Password
          </h3>

          {statusMsg && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                statusMsg.tone === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              New Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#132243] py-2.5 text-xs font-bold text-white hover:bg-[#1D3566] disabled:opacity-50"
          >
            {saving ? "Updating..." : "Update Password"}
          </button>
        </form>
      </div>

      <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 lg:col-span-7">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#132243]">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Active Effective RBAC Permissions ({permList.length})
          </h3>
          <span className="text-[11px] text-slate-400">
            Managed exclusively by SuperAdmin
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {permList.length === 0 ? (
            <p className="text-xs text-slate-400">No explicit permissions assigned.</p>
          ) : (
            permList.map((key) => (
              <div
                key={key}
                className="flex items-center gap-2 rounded-xl border border-slate-100 bg-[#132243]/[0.025] px-3 py-2 font-mono text-[11px] text-[#132243]/90"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {key}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

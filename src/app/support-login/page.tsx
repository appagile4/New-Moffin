"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { MofinnLogo } from "@/components/landing/MofinnLogo";
import { setSupportStaffToken, supportRequest } from "@/lib/supportClient";

export default function SupportStaffLoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [challengeToken, setChallengeToken] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg("");
    try {
      const data = await supportRequest<{
        requiresOtp: boolean;
        challengeToken?: string;
        token?: string;
      }>("/support/auth/login", {
        actor: "support_staff",
        method: "POST",
        body: { email: email.trim(), password },
      });

      if (data.requiresOtp && data.challengeToken) {
        setChallengeToken(data.challengeToken);
      } else if (data.token) {
        setSupportStaffToken(data.token);
        router.replace("/support-dashboard");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to authenticate staff account."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg("");
    try {
      const data = await supportRequest<{ token: string }>(
        "/support/auth/verify-mfa",
        {
          actor: "support_staff",
          method: "POST",
          body: { challengeToken, otp: otp.trim() },
        }
      );
      setSupportStaffToken(data.token);
      router.replace("/support-dashboard");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Invalid OTP verification code."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mofinn-panel-theme relative flex min-h-screen items-center justify-center overflow-hidden bg-white px-4 py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-36 right-0 h-96 w-96 rounded-full bg-[#2477FB]/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-36 left-0 h-96 w-96 rounded-full bg-[#1CDEF7]/12 blur-3xl"
      />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#132243]/10 bg-white p-8 shadow-[0_22px_54px_-16px_rgba(19,34,67,0.14)]">
        <div className="flex items-center justify-between">
          <MofinnLogo light={false} />
          <span className="inline-flex items-center gap-1 rounded-full border border-[#76AFF7]/45 bg-[#76AFF7]/15 px-2.5 py-1 text-[11px] font-bold text-[#2477FB]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Support Portal
          </span>
        </div>

        <h1 className="mt-6 text-xl font-bold tracking-tight text-[#132243]">
          {challengeToken ? "Two-Factor Verification" : "Support Specialist Sign In"}
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          {challengeToken
            ? `Enter the 6-digit security code sent to ${email}.`
            : "Role-based customer, vendor, live chat, and dispute workspace."}
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}

        {challengeToken ? (
          <form onSubmit={(e) => void handleVerifyOtp(e)} className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#132243]">
                6-Digit Email OTP
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="123456"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2477FB] py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#1B66E0] disabled:opacity-50"
            >
              {loading ? "Verifying..." : "Verify & Enter Workspace"}
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setChallengeToken("");
                setOtp("");
              }}
              className="w-full text-center text-xs font-semibold text-slate-500 hover:text-[#132243]"
            >
              Back to password login
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleLogin(e)} className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#132243]">
                Staff Work Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="specialist@mofinn.com"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#132243]">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-3.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute top-2.5 right-3 text-slate-400 hover:text-[#132243]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2477FB] py-3 text-xs font-bold uppercase tracking-wider text-white shadow-[0_10px_24px_rgba(36,119,251,0.25)] hover:bg-[#1B66E0] disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              {loading ? "Signing In..." : "Sign In to Support Desk"}
            </button>
          </form>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-[11px] text-slate-500">
          <Link href="/support" className="font-medium hover:text-[#2477FB]">
            Customer &amp; Vendor Help Center
          </Link>
          <Link href="/admin" className="font-semibold text-[#2477FB] hover:underline">
            SuperAdmin Portal →
          </Link>
        </div>
      </div>
    </main>
  );
}

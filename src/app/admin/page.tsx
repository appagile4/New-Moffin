"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { SkeletonBlock } from "@/components/ui/Skeleton";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearAuthError,
  hydrateSessionThunk,
  loginSuperAdminThunk,
} from "@/store/slices/authSlice";

function AdminLoginFrame({ children }: { children: ReactNode }) {
  return (
    <main className="mofinn-panel-theme relative flex min-h-[100dvh] w-full flex-col overflow-x-clip bg-white lg:flex-row">
      {/* Desktop Full-Screen Background */}
      <img
        src="/images/admin-login-bg.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 hidden h-full w-full object-cover object-[36%_center] lg:block xl:object-center"
      />

      {/* Mobile & Tablet Top Artwork Header */}
      <div className="relative w-full overflow-hidden lg:hidden">
        <img
          src="/images/admin-login-bg.png"
          alt="Mofinn Wallet Service Provider — Smart. Secure. Seamless."
          className="h-auto w-full object-cover"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white to-transparent" />
      </div>

      {/* Right-Column Login Modal */}
      <div className="relative z-10 -mt-2 flex w-full items-center justify-center px-4 pb-8 sm:-mt-4 sm:px-6 lg:mt-0 lg:ml-[39%] lg:w-[57%] lg:px-6 lg:pt-[clamp(5.5rem,23vh,13rem)] lg:pb-[clamp(1.25rem,4vh,3rem)] xl:ml-[40%] xl:w-[56%]">
        <div className="w-full max-w-[540px] lg:max-w-[clamp(26rem,38vw,34rem)] rounded-2xl border border-[#76AFF7]/35 bg-white/98 p-6 shadow-[0_22px_54px_-16px_rgba(19,34,67,0.16)] backdrop-blur-md sm:p-9 lg:p-10">
          {children}
        </div>
      </div>
    </main>
  );
}

export default function AdminLoginPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { admin, isAuthenticated, initialized, loading, error } =
    useAppSelector((state) => state.auth);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (!initialized) {
      void dispatch(hydrateSessionThunk());
    }
  }, [dispatch, initialized]);

  useEffect(() => {
    if (initialized && isAuthenticated && admin?.role === "super_admin") {
      router.replace("/admin/dashboard");
    }
  }, [initialized, isAuthenticated, admin, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    dispatch(clearAuthError());
    const action = await dispatch(
      loginSuperAdminThunk({ email: email.trim(), password })
    );
    if (loginSuperAdminThunk.fulfilled.match(action)) {
      router.replace("/admin/dashboard");
    }
  };

  if (!initialized) {
    return (
      <AdminLoginFrame>
        <div className="space-y-5">
          <div className="space-y-2">
            <SkeletonBlock className="h-6 w-44" />
            <SkeletonBlock className="h-4 w-64" />
          </div>
          <SkeletonBlock className="h-12 w-full rounded-xl" />
          <SkeletonBlock className="h-12 w-full rounded-xl" />
          <SkeletonBlock className="h-12 w-full rounded-xl" />
        </div>
      </AdminLoginFrame>
    );
  }

  return (
    <AdminLoginFrame>
      <div className="mb-7">
        <h1 className="text-[22px] font-bold tracking-[-0.02em] text-[#132243] sm:text-2xl">
          Mofinn Admin Sign In
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Enter your administrator email and password to continue.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] font-medium text-rose-700"
        >
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        <div>
          <label
            htmlFor="admin-email"
            className="mb-1.5 block text-[13px] font-semibold text-[#132243]"
          >
            Email
          </label>
          <input
            id="admin-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@mofinn.com"
            className="h-12 w-full rounded-lg border border-slate-300 bg-white px-4 text-[15px] text-[#132243] placeholder:text-slate-400 transition-colors focus:border-[#2477FB] focus:outline-none [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_#ffffff] [&:-webkit-autofill]:[-webkit-text-fill-color:#132243]"
          />
        </div>

        <div>
          <label
            htmlFor="admin-password"
            className="mb-1.5 block text-[13px] font-semibold text-[#132243]"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="admin-password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-12 w-full rounded-lg border border-slate-300 bg-white pl-4 pr-11 text-[15px] text-[#132243] placeholder:text-slate-400 transition-colors focus:border-[#2477FB] focus:outline-none [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_#ffffff] [&:-webkit-autofill]:[-webkit-text-fill-color:#132243]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1.5 text-slate-400 transition-colors hover:text-[#132243]"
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
          className="mt-2 flex h-12 w-full cursor-pointer items-center justify-center rounded-lg bg-[#2477FB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1B66E0] active:bg-[#132243] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>

      <div className="mt-7 flex items-center justify-between border-t border-slate-200/80 pt-4 text-xs text-slate-500">
        <span>Authorized Mofinn administrators only</span>
        <Link href="/" className="font-semibold text-[#2477FB] hover:underline">
          &larr; mofinn.net
        </Link>
      </div>
    </AdminLoginFrame>
  );
}

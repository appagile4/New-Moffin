"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, Lock, Mail, PenTool } from "lucide-react";
import { MofinnLogo } from "@/components/landing/MofinnLogo";
import { fetchBloggerDashboardApi, loginBloggerApi } from "@/lib/bloggerClient";

export default function BloggerLoginPage() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchBloggerDashboardApi()
      .then(() => {
        if (active) router.replace("/blogger/dashboard");
      })
      .catch(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await loginBloggerApi({ email: email.trim(), password });
      router.replace("/blogger/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Invalid blogger credentials. Please check with your SuperAdmin."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingSession) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="glass-panel-elevated w-full max-w-md rounded-3xl p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2621F3]/10 text-[#2621F3]">
            <PenTool className="h-5 w-5 animate-pulse" />
          </div>
          <p className="mt-4 text-sm font-semibold text-slate-900">
            Checking Mofinn Blogger session...
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 p-4 sm:p-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 right-0 h-96 w-96 rounded-full bg-indigo-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 left-0 h-96 w-96 rounded-full bg-cyan-400/15 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-md space-y-5">
        <div className="glass-panel-elevated rounded-3xl p-5 sm:p-9">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <Link href="/" className="focus:outline-none">
              <MofinnLogo light={false} showSubline />
            </Link>
            <span className="shrink-0 rounded-full border border-indigo-600/20 bg-indigo-500/10 px-3 py-1 text-[11px] font-bold text-[#2621F3]">
              Blogger Studio
            </span>
          </div>

          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Sign in to Editorial &amp; SEO Panel
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Use the writer credentials provisioned by your SuperAdmin to publish
            articles, optimize SEO metadata, and check customer &amp; reader
            reviews.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-rose-500/25 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="blogger-email"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
              >
                Blogger Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="blogger-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="writer@mofinn.com"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm text-slate-900 focus:border-[#2621F3] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="blogger-password"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="blogger-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-10 text-sm text-slate-900 focus:border-[#2621F3] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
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
              disabled={submitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#2621F3] px-5 py-3.5 text-sm font-bold text-white shadow-[0_12px_28px_rgba(38,33,243,0.3)] transition-all hover:bg-[#3732FF] disabled:opacity-60 cursor-pointer"
            >
              <span>{submitting ? "Signing in..." : "Open Blogger Dashboard"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-xs text-slate-500">
            <Link href="/" className="font-medium hover:text-slate-900">
              &larr; Back to Mofinn
            </Link>
            <Link
              href="/news-insights"
              className="font-semibold text-[#2621F3] hover:underline"
            >
              View News &amp; Insights
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

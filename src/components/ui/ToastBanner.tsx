"use client";

import { AlertCircle, CheckCircle2, X } from "lucide-react";

export function ToastBanner({
  tone,
  message,
  onClose,
}: {
  tone: "success" | "error";
  message: string;
  onClose: () => void;
}) {
  if (!message) return null;
  const isSuccess = tone === "success";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`glass-panel-elevated fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium ${
        isSuccess
          ? "border-emerald-500/30 text-emerald-900"
          : "border-rose-500/30 text-rose-900"
      }`}
    >
      {isSuccess ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
      ) : (
        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
      )}
      <span className="leading-snug">{message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="ml-2 rounded-lg p-1 text-slate-500 hover:bg-slate-900/5 hover:text-slate-800"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

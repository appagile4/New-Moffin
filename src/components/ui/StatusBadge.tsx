const STATUS_STYLES: Record<string, string> = {
  approved: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  eligible: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  published: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  active: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  completed: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  confirmed: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  payment_confirmed: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  success: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  pending: "bg-amber-500/12 text-amber-800 border-amber-600/25",
  draft: "bg-amber-500/12 text-amber-800 border-amber-600/25",
  pending_admin_response: "bg-amber-500/12 text-amber-800 border-amber-600/25",
  pending_admin_payment: "bg-amber-500/12 text-amber-800 border-amber-600/25",
  awaiting_vendor_verification: "bg-amber-500/12 text-amber-800 border-amber-600/25",
  payment_submitted: "bg-sky-500/12 text-sky-800 border-sky-600/25",
  payment_sent_by_admin: "bg-sky-500/12 text-sky-800 border-sky-600/25",
  awaiting_payment: "bg-sky-500/12 text-sky-800 border-sky-600/25",
  assigned: "bg-indigo-500/12 text-indigo-800 border-indigo-600/20",
  allocated: "bg-indigo-500/12 text-indigo-800 border-indigo-600/20",
  manual: "bg-violet-500/12 text-violet-800 border-violet-600/20",
  auto: "bg-slate-500/10 text-slate-700 border-slate-500/20",
  inactive: "bg-slate-500/10 text-slate-700 border-slate-500/20",
  scheduled: "bg-indigo-500/12 text-indigo-800 border-indigo-600/20",
  processing: "bg-sky-500/12 text-sky-800 border-sky-600/25",
  sent: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  sent_ticket: "bg-sky-500/12 text-sky-800 border-sky-600/25",
  ok: "bg-emerald-500/12 text-emerald-800 border-emerald-600/20",
  partially_failed: "bg-amber-500/12 text-amber-800 border-amber-600/25",
  no_token: "bg-slate-500/10 text-slate-700 border-slate-500/20",
  rejected: "bg-rose-500/12 text-rose-800 border-rose-600/20",
  locked: "bg-rose-500/12 text-rose-800 border-rose-600/20",
  blocked: "bg-rose-500/12 text-rose-800 border-rose-600/20",
  failed: "bg-rose-500/12 text-rose-800 border-rose-600/20",
  cancelled: "bg-rose-500/12 text-rose-800 border-rose-600/20",
};

export function StatusBadge({ status }: { status?: string | null }) {
  const raw = String(status || "unknown");
  const normalized = raw.toLowerCase().trim();
  const style =
    STATUS_STYLES[normalized] ??
    "bg-slate-500/10 text-slate-700 border-slate-500/20";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide capitalize whitespace-nowrap ${style}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {raw.replace(/_/g, " ").toLowerCase()}
    </span>
  );
}

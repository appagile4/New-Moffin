"use client";

export function MofinnLogo({
  light = true,
  showSubline = true,
}: {
  light?: boolean;
  showSubline?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/95 p-1.5 shadow-[0_6px_18px_rgba(37,99,235,0.28)]">
        <img
          src="/images/landing/mofinn-icon.png"
          alt="Mofinn Wallet Service Provider mark"
          className="h-full w-full object-contain"
        />
      </div>

      <div className="flex flex-col leading-none">
        <span
          className={`text-[24px] font-extrabold tracking-tight ${
            light ? "text-white" : "text-[#0F1E46]"
          }`}
        >
          mof<span className="text-[#38B6FF]">i</span>nn
        </span>
        {showSubline && (
          <div className="mt-1 flex items-center gap-1.5">
            <span
              className={`h-[1px] w-2 ${
                light ? "bg-cyan-300/60" : "bg-blue-500/60"
              }`}
            />
            <span
              className={`text-[7.5px] font-semibold uppercase tracking-[0.18em] ${
                light ? "text-slate-200/85" : "text-slate-500"
              }`}
            >
              WALLET SERVICE PROVIDER
            </span>
            <span
              className={`h-[1px] w-2 ${
                light ? "bg-cyan-300/60" : "bg-blue-500/60"
              }`}
            />
          </div>
        )}
      </div>
    </div>
  );
}

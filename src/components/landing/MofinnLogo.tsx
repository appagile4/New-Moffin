"use client";

export function MofinnLogo({
  light = true,
  showSubline = true,
}: {
  light?: boolean;
  showSubline?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-[clamp(0.5rem,1.4vw,0.75rem)] select-none">
      <div className="flex h-[clamp(2rem,min(8.5vw,4.5vh),2.75rem)] w-[clamp(2rem,min(8.5vw,4.5vh),2.75rem)] shrink-0 items-center justify-center rounded-xl bg-white/95 p-1.5 shadow-[0_6px_18px_rgba(37,99,235,0.28)]">
        <img
          src="/images/landing/mofinn-icon.png"
          alt="Mofinn Wallet Service Provider mark"
          className="h-full w-full object-contain"
        />
      </div>

      <div className="flex flex-col leading-none">
        <span
          className={`text-[clamp(1.18rem,calc(0.95rem+min(1vw,1.2vh)),1.5rem)] font-extrabold tracking-tight ${
            light ? "text-white" : "text-[#132243]"
          }`}
        >
          mof<span className="text-[#1CDEF7]">i</span>nn
        </span>
        {showSubline && (
          <div className="mt-0.5 sm:mt-1 flex items-center gap-1 sm:gap-1.5">
            <span
              className={`h-[1px] w-1.5 sm:w-2 ${
                light ? "bg-[#1CDEF7]/70" : "bg-[#2477FB]/65"
              }`}
            />
            <span
              className={`text-[clamp(0.4rem,0.9vw,0.47rem)] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.18em] whitespace-nowrap ${
                light ? "text-slate-200/85" : "text-[#132243]/65"
              }`}
            >
              WALLET SERVICE PROVIDER
            </span>
            <span
              className={`h-[1px] w-1.5 sm:w-2 ${
                light ? "bg-[#1CDEF7]/70" : "bg-[#2477FB]/65"
              }`}
            />
          </div>
        )}
      </div>
    </div>
  );
}

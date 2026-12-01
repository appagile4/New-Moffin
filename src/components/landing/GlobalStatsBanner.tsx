import { GLOBAL_STATS } from "@/data/landingData";
import { FourPointStar, OrbitRings } from "@/components/landing/OrbitRings";

export function GlobalStatsBanner() {
  return (
    <section
      className="relative flex min-h-[440px] items-center overflow-hidden py-20 sm:min-h-[510px] sm:py-24 lg:min-h-[560px]"
      style={{
        background: `
          radial-gradient(ellipse 60% 105% at 14% 52%, rgba(56, 52, 255, 0.96) 0%, rgba(36, 36, 232, 0.72) 48%, transparent 85%),
          linear-gradient(108deg, #2D2BFF 0%, #1F22D8 38%, #0B126E 70%, #020520 100%)
        `,
      }}
    >
      {/* Seamless Blended Global Earth Artwork on Right */}
      <img
        src="/images/landing/global-earth.jpg"
        alt="Global payment network visualization"
        loading="lazy"
        className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover object-[72%_50%] opacity-95 mix-blend-screen [mask-image:linear-gradient(90deg,transparent_0%,rgba(0,0,0,0.45)_28%,black_60%)] lg:w-[74%]"
      />

      {/* Subtle left cosmic tint & orbit rings */}
      <OrbitRings
        stroke="rgba(255, 255, 255, 0.14)"
        className="absolute left-[14%] -bottom-28 h-[420px] w-[420px]"
      />
      <FourPointStar
        size={14}
        color="#39D5F7"
        className="pointer-events-none absolute left-[35%] top-12 opacity-90"
      />

      <div className="relative z-10 mx-auto w-[80%]">
        <div className="grid max-w-[660px] grid-cols-1 gap-6 sm:grid-cols-2">
          {GLOBAL_STATS.map((stat, idx) => (
            <div
              key={stat.id}
              className="group relative rounded-xl border border-white/22 bg-white/[0.04] px-8 py-8 backdrop-blur-[8px] transition-all duration-300 hover:border-cyan-300/45 hover:bg-white/[0.09] sm:px-9 sm:py-9"
            >
              {idx === 1 && (
                <FourPointStar
                  size={15}
                  color="#39D5F7"
                  className="pointer-events-none absolute -right-2 bottom-6"
                />
              )}
              <p className="text-[44px] font-semibold tracking-tight text-white tabular-nums leading-none sm:text-[52px] lg:text-[56px]">
                {stat.value}
              </p>
              <p className="mt-3.5 text-[14.5px] leading-snug font-normal text-white/85 sm:text-[15.5px]">
                {stat.label}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

import { GLOBAL_STATS } from "@/data/landingData";
import { FourPointStar, OrbitRings } from "@/components/landing/OrbitRings";

export function GlobalStatsBanner() {
  return (
    <section
      className="relative flex min-h-[clamp(280px,54vh,540px)] items-center overflow-hidden py-[clamp(2.25rem,6.5vh,5.5rem)]"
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
        className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover object-[72%_50%] opacity-55 mix-blend-screen [mask-image:linear-gradient(90deg,transparent_0%,rgba(0,0,0,0.45)_28%,black_60%)] sm:opacity-80 lg:w-[74%] lg:opacity-95"
      />

      {/* Subtle left cosmic tint & orbit rings */}
      <OrbitRings
        stroke="rgba(255, 255, 255, 0.14)"
        className="absolute left-[14%] -bottom-28 h-[clamp(240px,42vmin,420px)] w-[clamp(240px,42vmin,420px)]"
      />
      <FourPointStar
        size={14}
        color="#39D5F7"
        className="pointer-events-none absolute left-[35%] top-12 opacity-90"
      />

      <div className="landing-container relative z-10">
        <div className="grid max-w-[660px] grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6">
          {GLOBAL_STATS.map((stat, idx) => (
            <div
              key={stat.id}
              className="group relative rounded-xl border border-white/22 bg-white/[0.06] p-[clamp(1.25rem,3vw,2.25rem)] backdrop-blur-[8px] transition-all duration-300 hover:border-cyan-300/45 hover:bg-white/[0.09]"
            >
              {idx === 1 && (
                <FourPointStar
                  size={15}
                  color="#39D5F7"
                  className="pointer-events-none absolute right-3 sm:-right-2 bottom-4 sm:bottom-6"
                />
              )}
              <p className="fluid-stat-value font-semibold tracking-tight text-white tabular-nums">
                {stat.value}
              </p>
              <p className="mt-3 text-[clamp(0.84rem,1.2vw,0.96rem)] leading-snug font-normal text-white/85">
                {stat.label}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

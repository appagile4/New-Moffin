"use client";

import { Globe, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import {
  HERO_FEATURES_LEFT,
  HERO_FEATURES_RIGHT,
  type HeroFeatureItem,
} from "@/data/landingData";
import { Navbar } from "@/components/landing/Navbar";
import { FourPointStar, OrbitRings } from "@/components/landing/OrbitRings";

interface HeroSectionProps {
  onNavigateSection: (sectionId: string) => void;
}

function FeatureGlyph({ icon }: { icon: HeroFeatureItem["icon"] }) {
  if (icon === "refresh") {
    return <RefreshCw className="h-4.5 w-4.5 text-slate-900" />;
  }
  if (icon === "globe") {
    return <Globe className="h-4.5 w-4.5 text-slate-900" />;
  }
  return <ShieldCheck className="h-4.5 w-4.5 text-slate-900" />;
}

export function HeroSection({ onNavigateSection }: HeroSectionProps) {
  return (
    <section
      id="business"
      className="relative overflow-x-clip bg-[#020542] text-white"
    >
      {/* Luminous cosmic royal-blue + cyan bottom-left arc */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `
            radial-gradient(ellipse 68% 58% at 24% 86%, rgba(30, 206, 255, 0.85) 0%, rgba(16, 86, 255, 0.56) 38%, rgba(4, 10, 79, 0.1) 70%, transparent 100%),
            radial-gradient(circle at 72% 48%, rgba(46, 56, 255, 0.52) 0%, rgba(10, 18, 98, 0.25) 45%, transparent 72%),
            linear-gradient(160deg, #02053D 0%, #030954 55%, #07127A 100%)
          `,
        }}
      />

      {/* Concentric orbital curves + stars */}
      <OrbitRings
        stroke="rgba(255, 255, 255, 0.09)"
        className="absolute -left-28 top-6 h-[340px] w-[340px] opacity-80"
      />
      <OrbitRings
        stroke="rgba(255, 255, 255, 0.08)"
        className="absolute right-[18%] bottom-6 h-[420px] w-[420px]"
      />
      <FourPointStar
        size={12}
        color="#39D5F7"
        className="pointer-events-none absolute left-[64%] top-20 opacity-85"
      />
      <FourPointStar
        size={10}
        color="#5B6CFF"
        className="pointer-events-none absolute left-[20%] top-32 opacity-75"
      />

      <Navbar onNavigateSection={onNavigateSection} />

      <div className="landing-container relative z-10 pt-[clamp(1rem,3vh,2.75rem)] pb-[clamp(2.5rem,6vh,5.5rem)]">
        <div className="grid grid-cols-1 items-start gap-[clamp(1.75rem,4vh,3rem)] lg:grid-cols-12 lg:gap-8">
          {/* LEFT HERO COPY */}
          <div className="lg:col-span-6 lg:pr-4">
            <div className="mb-3.5 inline-flex items-start sm:items-center gap-2 text-[clamp(0.72rem,1.1vw,0.84rem)] font-medium text-cyan-200/90">
              <Sparkles className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-cyan-300" />
              <span>
                Trusted by 250,000 businesses globally and 18 million consumers a
                year
              </span>
            </div>

            <h1 className="fluid-hero-title font-bold tracking-[-0.02em] text-white">
              Lift your experience with payments built for modern merchants
            </h1>

            <p className="fluid-body-lead mt-4 max-w-xl text-slate-200/85">
              In the experience economy, every payment is a moment that shapes
              how customers feel. Mofinn helps merchants deliver seamless,
              secure payment experiences that drive loyalty and growth.
            </p>

            <div className="mt-[clamp(1.25rem,3vh,2rem)] flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-4">
              <button
                type="button"
                onClick={() => onNavigateSection("contact")}
                className="rounded-sm border border-[#2D389C] bg-[#161B66]/90 px-[clamp(1.25rem,2vw,1.75rem)] py-[clamp(0.7rem,1.4vh,0.9rem)] text-center text-xs font-bold uppercase tracking-[0.09em] text-white transition-all hover:border-cyan-400/60 hover:bg-[#1E2585] cursor-pointer"
              >
                LET&apos;S TALK
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection("solutions")}
                className="rounded-sm bg-[#3529FF] px-[clamp(1.25rem,2vw,1.75rem)] py-[clamp(0.7rem,1.4vh,0.9rem)] text-center text-xs font-bold uppercase tracking-[0.09em] text-white shadow-[0_12px_28px_rgba(53,41,255,0.45)] transition-all hover:bg-[#493EFF] cursor-pointer"
              >
                EXPLORE SOLUTIONS
              </button>
            </div>

            {/* Bottom 2-column feature icons */}
            <div className="mt-[clamp(1.75rem,4.5vh,4.5rem)] grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 sm:gap-y-5 lg:gap-y-6">
              <div className="space-y-4 sm:space-y-5 lg:space-y-6">
                {HERO_FEATURES_LEFT.map((item) => (
                  <div key={item.id} className="flex items-start gap-3.5 sm:gap-4">
                    <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm">
                      <FeatureGlyph icon={item.icon} />
                    </div>
                    <p className="text-[13px] leading-[1.45] font-medium text-white/95">
                      {item.title}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-4 sm:space-y-5 lg:space-y-6">
                {HERO_FEATURES_RIGHT.map((item) => (
                  <div key={item.id} className="flex items-start gap-3.5 sm:gap-4">
                    <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm">
                      <FeatureGlyph icon={item.icon} />
                    </div>
                    <p className="text-[13px] leading-[1.45] font-medium text-white/95">
                      {item.title}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT EXACT COMPOSITE DEVICE MOCKUPS */}
          <div className="relative lg:col-span-6 lg:min-h-[clamp(320px,48vh,470px)]">
            {/* Background Desktop Web App Screenshot */}
            <div className="relative mx-auto lg:ml-auto w-full max-w-[clamp(260px,min(92vw,68vh),620px)] lg:translate-x-4 xl:translate-x-8 lg:translate-y-4">
              <img
                src="/images/landing/hero-desktop.png"
                alt="Mofinn Merchant Desktop Analytics Dashboard"
                className="w-full rounded-xl drop-shadow-[0_32px_70px_rgba(2,6,40,0.6)]"
              />
            </div>

            {/* Overlapping Foreground Mobile App Screenshot breaking smoothly across fold */}
            <div className="relative z-20 mx-auto -mt-[clamp(2.25rem,8vh,7.5rem)] -mb-[clamp(2rem,5vh,4.5rem)] w-[clamp(145px,min(44vw,29vh),245px)] sm:ml-6 lg:absolute lg:-left-6 lg:top-[clamp(1.75rem,5vh,4rem)] lg:mt-0 lg:mb-0 lg:w-[clamp(180px,min(21vw,34vh),265px)] xl:-left-8">
              <img
                src="/images/landing/hero-phone.png"
                alt="Mofinn Mobile Dashboard Application"
                className="w-full drop-shadow-[0_28px_55px_rgba(2,6,35,0.52)]"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

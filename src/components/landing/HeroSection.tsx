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

      <div className="relative z-10 mx-auto w-[80%] pt-8 pb-20 lg:pt-12 lg:pb-24">
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-8">
          {/* LEFT HERO COPY */}
          <div className="lg:col-span-6 lg:pr-4">
            <div className="mb-4 inline-flex items-center gap-2 text-xs font-medium text-cyan-200/90 sm:text-[13.5px]">
              <Sparkles className="h-4 w-4 text-cyan-300" />
              <span>
                Trusted by 250,000 businesses globally and 18 million consumers a
                year
              </span>
            </div>

            <h1 className="text-[36px] font-bold leading-[1.12] tracking-[-0.02em] text-white sm:text-[48px] lg:text-[54px]">
              Lift your experience with payments built for modern merchants
            </h1>

            <p className="mt-5 max-w-xl text-[15px] leading-[1.68] text-slate-200/85 sm:text-[16px]">
              In the experience economy, every payment is a moment that shapes
              how customers feel. Mofinn helps merchants deliver seamless,
              secure payment experiences that drive loyalty and growth.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigateSection("contact")}
                className="rounded-sm border border-[#2D389C] bg-[#161B66]/90 px-7 py-3.5 text-xs font-bold uppercase tracking-[0.09em] text-white transition-all hover:border-cyan-400/60 hover:bg-[#1E2585] cursor-pointer"
              >
                LET&apos;S TALK
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection("solutions")}
                className="rounded-sm bg-[#3529FF] px-7 py-3.5 text-xs font-bold uppercase tracking-[0.09em] text-white shadow-[0_12px_28px_rgba(53,41,255,0.45)] transition-all hover:bg-[#493EFF] cursor-pointer"
              >
                EXPLORE SOLUTIONS
              </button>
            </div>

            {/* Bottom 2-column feature icons */}
            <div className="mt-16 grid grid-cols-1 gap-x-9 gap-y-6 sm:grid-cols-2 lg:mt-20">
              <div className="space-y-6">
                {HERO_FEATURES_LEFT.map((item) => (
                  <div key={item.id} className="flex items-start gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm">
                      <FeatureGlyph icon={item.icon} />
                    </div>
                    <p className="text-[13px] leading-[1.45] font-medium text-white/95">
                      {item.title}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-6">
                {HERO_FEATURES_RIGHT.map((item) => (
                  <div key={item.id} className="flex items-start gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm">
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
          <div className="relative lg:col-span-6 lg:min-h-[480px]">
            {/* Background Desktop Web App Screenshot */}
            <div className="relative ml-auto w-full max-w-[640px] lg:translate-x-10 lg:translate-y-4">
              <img
                src="/images/landing/hero-desktop.png"
                alt="Mofinn Merchant Desktop Analytics Dashboard"
                className="w-full rounded-xl drop-shadow-[0_32px_70px_rgba(2,6,40,0.6)]"
              />
            </div>

            {/* Overlapping Foreground Mobile App Screenshot breaking smoothly across fold */}
            <div className="relative z-20 mx-auto -mt-20 -mb-28 w-[245px] sm:-mt-56 sm:ml-4 sm:-mb-36 lg:absolute lg:-left-8 lg:top-16 lg:mt-0 lg:mb-0 lg:w-[275px]">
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

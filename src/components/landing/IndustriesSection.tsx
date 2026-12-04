"use client";

import { BarChart3 } from "lucide-react";
import { INDUSTRIES_LIST } from "@/data/landingData";

interface IndustriesSectionProps {
  selectedIndustry: string;
  onSelectIndustry: (industryTitle: string) => void;
}

export function IndustriesSection({
  selectedIndustry,
  onSelectIndustry,
}: IndustriesSectionProps) {
  return (
    <section id="industries" className="bg-white py-[clamp(2.5rem,6.5vh,5.5rem)]">
      <div className="landing-container">
        {/* Centered Header */}
        <div className="mx-auto mb-[clamp(1.75rem,4.5vh,3.5rem)] max-w-2xl text-center">
          <h2 className="fluid-section-title font-bold tracking-tight text-[#0B1021]">
            Industries We Serve
          </h2>
          <p className="mt-3 sm:mt-3.5 text-[14px] leading-[1.65] text-slate-500">
            In the experience economy, every payment is a moment that shapes how
            customers feel. Mofinn helps merchants deliver seamless, secure
            payment experiences that drive loyalty and growth.
          </p>
        </div>

        {/* 4x2 Card Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
          {INDUSTRIES_LIST.map((item) => {
            const isSelected = selectedIndustry === item.title;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectIndustry(item.title)}
                className={`group relative aspect-[1.15/1] sm:aspect-[1.04/1] w-full overflow-hidden rounded-xl text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl cursor-pointer ${
                  isSelected ? "ring-2 ring-[#3529FF] ring-offset-2" : ""
                }`}
              >
                <img
                  src={item.image}
                  alt={item.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />

                {/* Bottom Dark Scrim */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(5,8,20,0.88) 100%)",
                  }}
                />

                {/* Footer Row with Icon, Title & Enterprise/SMB pills */}
                <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-1.5 px-3.5 py-3 sm:px-4 sm:py-3.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <BarChart3 className="h-4 w-4 shrink-0 text-white/95" />
                    <span className="truncate text-[13px] font-bold text-white">
                      {item.title}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {item.badges.map((badge) => (
                      <span
                        key={badge}
                        className="rounded-full border border-white/40 bg-black/25 px-2 py-0.5 text-[9.5px] font-semibold text-white/95 backdrop-blur-xs"
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

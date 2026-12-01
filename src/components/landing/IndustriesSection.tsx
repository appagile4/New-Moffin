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
    <section id="industries" className="bg-white py-20 sm:py-24">
      <div className="mx-auto w-[80%]">
        {/* Centered Header */}
        <div className="mx-auto mb-14 max-w-2xl text-center">
          <h2 className="text-[34px] font-bold tracking-tight text-[#0B1021] sm:text-[42px]">
            Industries We Serve
          </h2>
          <p className="mt-3.5 text-[14px] leading-[1.65] text-slate-500">
            In the experience economy, every payment is a moment that shapes how
            customers feel. Mofinn helps merchants deliver seamless, secure
            payment experiences that drive loyalty and growth.
          </p>
        </div>

        {/* 4x2 Card Grid */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {INDUSTRIES_LIST.map((item) => {
            const isSelected = selectedIndustry === item.title;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectIndustry(item.title)}
                className={`group relative aspect-[1.04/1] w-full overflow-hidden rounded-xl text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl cursor-pointer ${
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
                      "linear-gradient(180deg, rgba(0,0,0,0) 45%, rgba(5,8,20,0.84) 100%)",
                  }}
                />

                {/* Footer Row with Icon, Title & Enterprise/SMB pills */}
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-4 py-3.5">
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
                        className="rounded-full border border-white/40 bg-black/25 px-2.5 py-0.5 text-[9.5px] font-semibold text-white/95 backdrop-blur-xs"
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

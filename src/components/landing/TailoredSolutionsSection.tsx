"use client";

import { useState } from "react";
import { TAILORED_SEGMENTS, type TailoredSegmentItem } from "@/data/landingData";
import { FourPointStar } from "@/components/landing/OrbitRings";

interface TailoredSolutionsSectionProps {
  onSelectSegment: (segmentLabel: string) => void;
}

export function TailoredSolutionsSection({
  onSelectSegment,
}: TailoredSolutionsSectionProps) {
  const [activeSegmentId, setActiveSegmentId] =
    useState<TailoredSegmentItem["id"]>("enterprise");
  const activeSegment =
    TAILORED_SEGMENTS.find((s) => s.id === activeSegmentId) ??
    TAILORED_SEGMENTS[0];

  return (
    <section className="overflow-x-clip bg-white py-[clamp(2.5rem,6.5vh,5.5rem)]">
      <div className="landing-container">
        {/* Heading split */}
        <div className="mb-[clamp(1.75rem,4vh,3rem)] flex flex-col justify-between gap-4 sm:gap-6 md:flex-row md:items-end">
          <h2 className="fluid-section-title font-bold tracking-tight text-[#0B1021]">
            Tailored solutions,
            <br />
            built for your business
          </h2>

          <p className="max-w-lg text-[14px] leading-[1.65] text-slate-600">
            In the experience economy, every payment is a moment that shapes how
            customers feel. Mofinn helps merchants deliver seamless, secure
            payment experiences that drive loyalty and growth.
          </p>
        </div>

        {/* Underline Segment Tabs */}
        <div className="mb-[clamp(2rem,4.5vh,3.5rem)] grid max-w-3xl grid-cols-2 gap-4 sm:gap-10">
          {TAILORED_SEGMENTS.map((seg) => {
            const isActive = seg.id === activeSegmentId;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => setActiveSegmentId(seg.id)}
                className={`border-b-2 pb-3 text-left text-[12px] sm:text-[13px] tracking-[0.06em] sm:tracking-[0.07em] transition-colors cursor-pointer ${
                  isActive
                    ? "border-[#3529FF] font-bold text-[#3529FF]"
                    : "border-slate-200 font-semibold text-slate-500 hover:border-slate-400 hover:text-slate-700"
                }`}
              >
                {seg.tabLabel}
              </button>
            );
          })}
        </div>

        {/* Feature Split Row */}
        <div className="grid grid-cols-1 items-center gap-[clamp(2rem,4.5vh,3rem)] lg:grid-cols-12">
          {/* Left Copy */}
          <div className="lg:col-span-6">
            <h3 className="fluid-subsection-title font-bold tracking-tight text-[#0A0E1A]">
              {activeSegment.heading}
            </h3>

            <p className="mt-3.5 max-w-lg text-[14px] leading-[1.65] text-slate-600">
              {activeSegment.description}
            </p>

            <ul className="mt-[clamp(1.1rem,2.8vh,1.75rem)] space-y-3">
              {activeSegment.bullets.map((bullet) => (
                <li
                  key={bullet}
                  className="flex items-start sm:items-center gap-3 sm:gap-3.5 text-[13.5px] sm:text-[14px] font-semibold text-slate-800"
                >
                  <span className="mt-1.5 sm:mt-0 h-2 w-2 shrink-0 bg-[#2AD5E8]" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => onSelectSegment(activeSegment.tabLabel)}
              className="mt-[clamp(1.4rem,3.5vh,2.25rem)] w-full sm:w-auto rounded-sm bg-[#3529FF] px-5 sm:px-7 py-3.5 text-center text-xs font-bold uppercase tracking-[0.07em] sm:tracking-[0.08em] text-white shadow-[0_10px_24px_rgba(53,41,255,0.32)] transition-all hover:bg-[#493EFF] cursor-pointer"
            >
              LEARN MORE ABOUT OUR SOLUTIONS
            </button>
          </div>

          {/* Right Skyscrapers Squircle Photo + Accent Circle + Stars */}
          <div className="relative flex justify-center lg:col-span-6 lg:justify-end">
            <div className="relative w-full max-w-[clamp(220px,min(72vw,44vh),420px)]">
              {/* Royal indigo orb top-right behind squircle */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-3 -top-4 h-[clamp(5.5rem,min(22vw,16vh),10.5rem)] w-[clamp(5.5rem,min(22vw,16vh),10.5rem)] sm:-right-6 sm:-top-7 rounded-full bg-[#2621F3]"
              />

              {/* Rounded Squircle Photo */}
              <div className="relative z-10 aspect-square w-full overflow-hidden rounded-[clamp(44px,12vmin,92px)] shadow-[0_22px_50px_-15px_rgba(15,23,42,0.2)]">
                <img
                  src="/images/landing/skyscrapers-up.jpg"
                  alt="Modern enterprise skyscrapers looking upward"
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>

              {/* Sparkles bottom-left */}
              <FourPointStar
                size={24}
                color="#2CD6EA"
                className="pointer-events-none absolute -left-3 sm:-left-5 bottom-5 sm:bottom-7 z-20"
              />
              <FourPointStar
                size={14}
                color="#2621F3"
                className="pointer-events-none absolute left-8 sm:left-10 -bottom-4 sm:-bottom-6 z-20"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

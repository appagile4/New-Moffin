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
    <section className="bg-white py-16 sm:py-24">
      <div className="mx-auto w-[80%]">
        {/* Heading split */}
        <div className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <h2 className="text-[34px] font-bold leading-[1.14] tracking-tight text-[#0B1021] sm:text-[44px]">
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
        <div className="mb-14 grid max-w-3xl grid-cols-2 gap-10">
          {TAILORED_SEGMENTS.map((seg) => {
            const isActive = seg.id === activeSegmentId;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => setActiveSegmentId(seg.id)}
                className={`border-b-2 pb-3 text-left text-[13px] tracking-[0.07em] transition-colors cursor-pointer ${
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
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left Copy */}
          <div className="lg:col-span-6">
            <h3 className="text-[28px] font-bold tracking-tight text-[#0A0E1A] sm:text-[32px]">
              {activeSegment.heading}
            </h3>

            <p className="mt-4 max-w-lg text-[14px] leading-[1.65] text-slate-600">
              {activeSegment.description}
            </p>

            <ul className="mt-7 space-y-3.5">
              {activeSegment.bullets.map((bullet) => (
                <li
                  key={bullet}
                  className="flex items-center gap-3.5 text-[14px] font-semibold text-slate-800"
                >
                  <span className="h-2 w-2 shrink-0 bg-[#2AD5E8]" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => onSelectSegment(activeSegment.tabLabel)}
              className="mt-9 rounded-sm bg-[#3529FF] px-7 py-3.5 text-xs font-bold uppercase tracking-[0.08em] text-white shadow-[0_10px_24px_rgba(53,41,255,0.32)] transition-all hover:bg-[#493EFF] cursor-pointer"
            >
              LEARN MORE ABOUT OUR SOLUTIONS
            </button>
          </div>

          {/* Right Skyscrapers Squircle Photo + Accent Circle + Stars */}
          <div className="relative flex justify-center lg:col-span-6 lg:justify-end">
            <div className="relative w-full max-w-[430px]">
              {/* Royal indigo orb top-right behind squircle */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-6 -top-7 h-44 w-44 rounded-full bg-[#2621F3]"
              />

              {/* Rounded Squircle Photo */}
              <div className="relative z-10 aspect-square w-full overflow-hidden rounded-[96px] shadow-[0_22px_50px_-15px_rgba(15,23,42,0.2)]">
                <img
                  src="/images/landing/skyscrapers-up.jpg"
                  alt="Modern enterprise skyscrapers looking upward"
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>

              {/* Sparkles bottom-left */}
              <FourPointStar
                size={28}
                color="#2CD6EA"
                className="pointer-events-none absolute -left-5 bottom-7 z-20"
              />
              <FourPointStar
                size={15}
                color="#2621F3"
                className="pointer-events-none absolute left-10 -bottom-6 z-20"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

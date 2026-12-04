"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { SERVICE_OFFERS } from "@/data/landingData";
import { FourPointStar, OrbitRings } from "@/components/landing/OrbitRings";

interface ServicesTabsSectionProps {
  onSelectSolution: (serviceTitle: string) => void;
}

function LocalPaymentLogosShowcase() {
  return (
    <div className="relative z-10 h-[clamp(185px,33vh,335px)] w-full max-w-[clamp(245px,min(84vw,60vh),480px)]">
      <img
        src="/images/landing/logo-paypal.png"
        alt="PayPal"
        loading="lazy"
        className="absolute left-[10%] top-[6%] h-[clamp(1.4rem,min(4.6vw,4vh),2.75rem)] w-auto object-contain transition-transform duration-300 hover:scale-105 sm:left-[14%]"
      />
      <img
        src="/images/landing/logo-playplus.png"
        alt="Play+"
        loading="lazy"
        className="absolute right-[6%] top-[16%] h-[clamp(1.6rem,min(5vw,4.5vh),3rem)] w-auto object-contain transition-transform duration-300 hover:scale-105 sm:top-[18%]"
      />
      <img
        src="/images/landing/logo-applepay.png"
        alt="Apple Pay"
        loading="lazy"
        className="absolute left-[42%] top-[36%] h-[clamp(1.25rem,min(4vw,3.4vh),2rem)] w-auto object-contain transition-transform duration-300 hover:scale-105 sm:left-[44%]"
      />
      <img
        src="/images/landing/logo-pix.png"
        alt="Pix"
        loading="lazy"
        className="absolute left-[6%] top-[52%] h-[clamp(1.85rem,min(5.8vw,5vh),3.5rem)] w-auto object-contain transition-transform duration-300 hover:scale-105 sm:left-[8%] sm:top-[50%]"
      />
      <img
        src="/images/landing/logo-googlepay.png"
        alt="Google Pay"
        loading="lazy"
        className="absolute right-[6%] bottom-[20%] h-[clamp(1.25rem,min(4vw,3.4vh),2rem)] w-auto object-contain transition-transform duration-300 hover:scale-105 sm:right-[8%] sm:bottom-[22%]"
      />
      <img
        src="/images/landing/logo-alipay.png"
        alt="Alipay"
        loading="lazy"
        className="absolute left-[24%] bottom-[6%] h-[clamp(1.25rem,min(4vw,3.4vh),2rem)] w-auto object-contain transition-transform duration-300 hover:scale-105 sm:left-[26%]"
      />
    </div>
  );
}

export function ServicesTabsSection({
  onSelectSolution,
}: ServicesTabsSectionProps) {
  const [activeId, setActiveId] = useState<string>(SERVICE_OFFERS[0].id);
  const tabStripRef = useRef<HTMLDivElement | null>(null);

  const activeOffer =
    SERVICE_OFFERS.find((item) => item.id === activeId) ?? SERVICE_OFFERS[0];
  const isImageLeft = activeOffer.layout === "image-left";

  const handleSelectTab = (
    offerId: string,
    buttonEl: HTMLButtonElement | null
  ) => {
    setActiveId(offerId);
    if (buttonEl) {
      buttonEl.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "nearest",
      });
    }
  };

  const scrollTabs = (direction: -1 | 1) => {
    tabStripRef.current?.scrollBy({
      left: direction * 240,
      behavior: "smooth",
    });
  };

  return (
    <section
      id="solutions"
      className="relative overflow-hidden bg-white py-[clamp(2.5rem,6.5vh,5.5rem)]"
    >
      <div className="landing-container">
        <div className="mb-3.5">
          <span className="inline-block rounded-full border border-slate-300 px-4 py-1 text-xs font-medium text-slate-600">
            Services
          </span>
        </div>

        {/* Section Heading Split */}
        <div className="mb-[clamp(1.75rem,4vh,3rem)] flex flex-col justify-between gap-4 sm:gap-6 md:flex-row md:items-end">
          <h2 className="fluid-section-title font-bold tracking-tight text-[#0B1021]">
            What We Offer
            <br />
            to grow your business
          </h2>

          <p className="fluid-body-lead max-w-lg text-slate-600">
            In the experience economy, every payment is a moment that shapes how
            customers feel. Mofinn helps merchants deliver seamless, secure
            payment experiences that drive loyalty and growth.
          </p>
        </div>

        {/* Main Panel Container */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-[#F5F7FF] shadow-[0_16px_42px_-18px_rgba(15,23,42,0.09)]">
          {/* Slanted Tab Strip with bright cyan underline */}
          <div className="relative flex items-stretch border-b-[3px] border-[#2AD5E8] bg-white">
            <div
              ref={tabStripRef}
              className="flex flex-1 items-stretch overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {SERVICE_OFFERS.map((offer, index) => {
                const isActive = offer.id === activeId;
                const isOdd = index % 2 === 1;
                const outerClip =
                  index === 0
                    ? "polygon(0 0, calc(100% - 14px) 0, 100% 100%, 0 100%)"
                    : isOdd
                      ? "polygon(0 0, 100% 0, calc(100% - 14px) 100%, 14px 100%)"
                      : "polygon(14px 0, calc(100% - 14px) 0, 100% 100%, 0 100%)";

                return (
                  <div
                    key={offer.id}
                    className={`relative shrink-0 ${
                      isActive ? "z-20 bg-[#2AD5E8]" : "z-10 bg-slate-300"
                    }`}
                    style={{
                      clipPath: outerClip,
                      padding: index === 0 ? "0 1px 0 0" : "0 1px",
                      marginLeft: index === 0 ? "0px" : "-13px",
                    }}
                  >
                    <button
                      type="button"
                      onClick={(e) => handleSelectTab(offer.id, e.currentTarget)}
                      className={`h-full w-full whitespace-nowrap px-5 py-3 text-[12.5px] transition-colors cursor-pointer sm:px-7 sm:py-3.5 sm:text-[13.5px] ${
                        isActive
                          ? "bg-[#2AD5E8] font-bold text-slate-950"
                          : "bg-white font-medium text-slate-700 hover:bg-slate-50"
                      }`}
                      style={{ clipPath: outerClip }}
                    >
                      {offer.tabLabel}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Slim horizontal scroll controls for desktop & tablet */}
            <div className="z-30 flex shrink-0 items-center border-l border-slate-200 bg-white/95 px-1 backdrop-blur-sm">
              <button
                type="button"
                aria-label="Scroll service tabs left"
                onClick={() => scrollTabs(-1)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Scroll service tabs right"
                onClick={() => scrollTabs(1)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Active Tab Body */}
          <div className="relative grid grid-cols-1 items-center gap-8 px-[clamp(1.25rem,3.5vw,3.5rem)] py-[clamp(1.75rem,4.5vh,3.5rem)] lg:min-h-[clamp(330px,52vh,460px)] lg:grid-cols-12 lg:gap-10">
            {/* Copy Column */}
            <div
              className={`relative z-10 lg:col-span-6 ${
                isImageLeft ? "order-1 lg:order-2 lg:pl-6" : "order-1 lg:pr-4"
              }`}
            >
              <h3 className="fluid-subsection-title font-bold tracking-tight text-[#0A0E1A]">
                {activeOffer.title}
              </h3>

              <p className="mt-3.5 max-w-xl text-[clamp(0.86rem,1.2vw,0.96rem)] leading-[1.68] text-slate-600">
                {activeOffer.description}
              </p>

              <ul className="mt-[clamp(1rem,2.5vh,1.75rem)] space-y-2.5 sm:space-y-3">
                {activeOffer.bullets.map((bullet) => (
                  <li
                    key={bullet}
                    className="flex items-start sm:items-center gap-3 sm:gap-3.5 text-[13.5px] font-medium text-slate-700 sm:text-[14.5px]"
                  >
                    <span className="mt-0.5 sm:mt-0 flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border border-[#2AD5E8] bg-cyan-50 text-[10px] font-bold text-[#0EA5E9]">
                      ✓
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => onSelectSolution(activeOffer.title)}
                className="mt-[clamp(1.25rem,3vh,2rem)] w-full sm:w-auto rounded-sm bg-[#3529FF] px-8 py-3 text-center text-xs font-bold uppercase tracking-[0.08em] text-white shadow-[0_10px_24px_rgba(53,41,255,0.32)] transition-all hover:bg-[#493EFF] cursor-pointer"
              >
                KNOW MORE
              </button>
            </div>

            {/* Visual Column + Orbital Rings & Stars */}
            <div
              className={`relative flex min-h-[clamp(200px,36vh,320px)] items-center justify-center lg:col-span-6 ${
                isImageLeft ? "order-2 lg:order-1" : "order-2"
              }`}
            >
              <OrbitRings
                stroke="rgba(53, 41, 255, 0.24)"
                className={`absolute h-[clamp(240px,46vmin,460px)] w-[clamp(240px,46vmin,460px)] ${
                  isImageLeft ? "-left-4 sm:-left-8" : "-right-4 sm:-right-6"
                }`}
              />

              {/* Stars facing toward copy on the orbital ring perimeter */}
              <FourPointStar
                size={16}
                color="#3529FF"
                className={`pointer-events-none absolute top-10 sm:top-16 z-20 ${
                  isImageLeft ? "right-6 sm:right-14" : "left-6 sm:left-12"
                }`}
              />
              <FourPointStar
                size={13}
                color="#2AD5E8"
                className={`pointer-events-none absolute bottom-10 sm:bottom-14 z-20 ${
                  isImageLeft ? "right-12 sm:right-28" : "left-12 sm:left-24"
                }`}
              />

              {activeOffer.visualType === "logos" ? (
                <LocalPaymentLogosShowcase />
              ) : (
                <img
                  src={activeOffer.image}
                  alt={activeOffer.title}
                  loading="lazy"
                  className="relative z-10 max-h-[clamp(165px,34vh,330px)] w-auto object-contain drop-shadow-[0_18px_32px_rgba(38,33,243,0.18)] transition-all duration-300"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

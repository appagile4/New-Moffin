import {
  WHY_CHOOSE_DESCRIPTION,
  WHY_CHOOSE_ITEMS,
  type BentoFeatureItem,
} from "@/data/landingData";
import { FourPointStar, OrbitRings } from "@/components/landing/OrbitRings";

function BentoCardArtwork({
  src,
  alt,
  className = "",
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  return (
    <div className={`relative flex items-center justify-center ${className}`}>
      <OrbitRings
        stroke="rgba(59, 130, 246, 0.24)"
        className="absolute h-72 w-72"
      />
      <FourPointStar
        size={11}
        color="#2DD4E8"
        className="pointer-events-none absolute right-5 bottom-6 z-10"
      />
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className="relative z-10 h-full w-auto max-w-[92%] object-contain drop-shadow-[0_14px_24px_rgba(38,33,243,0.14)]"
      />
    </div>
  );
}

function StandardBentoCard({
  item,
  cardClassName = "min-h-[385px] sm:h-[420px]",
  artClassName = "h-[215px] sm:h-[230px]",
}: {
  item: BentoFeatureItem;
  cardClassName?: string;
  artClassName?: string;
}) {
  const isTextTop = item.variant === "top-text";

  return (
    <article
      className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200/60 p-6 transition-transform duration-300 hover:-translate-y-1 sm:p-7 ${cardClassName}`}
      style={{ background: item.gradient }}
    >
      {isTextTop ? (
        <>
          <div className="relative z-20">
            <h3 className="text-[22px] font-bold tracking-tight text-[#0A0E1A]">
              {item.title}
            </h3>
            <p className="mt-2.5 text-[13.5px] leading-[1.6] text-slate-600">
              {item.description}
            </p>
          </div>
          <BentoCardArtwork
            src={item.image}
            alt={item.title}
            className={`mt-2 -mb-2 w-full ${artClassName}`}
          />
        </>
      ) : (
        <>
          <BentoCardArtwork
            src={item.image}
            alt={item.title}
            className={`-mt-2 mb-2 w-full ${artClassName}`}
          />
          <div className="relative z-20">
            <h3 className="text-[22px] font-bold tracking-tight text-[#0A0E1A]">
              {item.title}
            </h3>
            <p className="mt-2.5 text-[13.5px] leading-[1.6] text-slate-600">
              {item.description}
            </p>
          </div>
        </>
      )}
    </article>
  );
}

export function WhyChooseSection() {
  const rowOne = WHY_CHOOSE_ITEMS.slice(0, 3);
  const securityCard = WHY_CHOOSE_ITEMS[3];
  const integrationCard = WHY_CHOOSE_ITEMS[4];

  return (
    <section
      id="why-mofinn"
      className="relative overflow-hidden bg-white pt-32 pb-20 sm:pt-36 sm:pb-24 lg:pt-28"
    >
      {/* Top-left delicate orbit decoration matching screenshot */}
      <OrbitRings
        stroke="rgba(59, 40, 255, 0.28)"
        className="absolute -left-24 -top-24 h-[360px] w-[360px]"
      />
      <FourPointStar
        size={13}
        color="#2DD4E8"
        className="pointer-events-none absolute left-28 top-6"
      />
      <FourPointStar
        size={15}
        color="#3529FF"
        className="pointer-events-none absolute left-48 top-24"
      />

      <div className="relative z-10 mx-auto w-[80%]">
        {/* Heading split row */}
        <div className="mb-14 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="relative">
            <h2 className="text-[36px] font-bold leading-[1.12] tracking-tight text-[#0B1021] sm:text-[46px]">
              Why Choose
              <br />
              M<span className="relative inline-block">
                o
                <span className="absolute -top-2.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#0B1021]" />
              </span>
              finn
            </h2>
          </div>

          <p className="max-w-lg text-[14px] leading-[1.65] text-slate-600">
            {WHY_CHOOSE_DESCRIPTION}
          </p>
        </div>

        {/* Row 1: 3 Equal Bento Cards */}
        <div className="grid grid-cols-1 gap-7 md:grid-cols-3">
          {rowOne.map((item) => (
            <StandardBentoCard key={item.id} item={item} />
          ))}
        </div>

        {/* Row 2: Wide Security Card (7 cols) + Integration Card (5 cols) */}
        <div className="mt-7 grid grid-cols-1 gap-7 md:grid-cols-12">
          {/* Wide Card: Security & Compliance */}
          <article
            className="relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-xl border border-slate-200/60 p-7 transition-transform duration-300 hover:-translate-y-1 md:col-span-7 sm:h-[370px] sm:p-8"
            style={{ background: securityCard.gradient }}
          >
            <OrbitRings
              stroke="rgba(59, 130, 246, 0.22)"
              className="absolute right-4 -bottom-24 h-96 w-96"
            />
            <FourPointStar
              size={12}
              color="#2DD4E8"
              className="pointer-events-none absolute right-24 top-16"
            />
            <div className="relative z-20 max-w-md">
              <h3 className="text-[22px] font-bold tracking-tight text-[#0A0E1A]">
                {securityCard.title}
              </h3>
              <p className="mt-3 text-[13.5px] leading-[1.65] text-slate-600">
                {securityCard.description}
              </p>
            </div>

            <div className="pointer-events-none relative z-10 mt-2 flex justify-end md:mt-0 md:block">
              <img
                src={securityCard.image}
                alt={securityCard.title}
                loading="lazy"
                className="h-56 w-auto object-contain drop-shadow-[0_14px_24px_rgba(38,33,243,0.14)] md:absolute md:-bottom-10 md:right-8 md:h-[268px]"
              />
            </div>
          </article>

          {/* Narrower Card: Seamless Integration */}
          <div className="md:col-span-5">
            <StandardBentoCard
              item={integrationCard}
              cardClassName="min-h-[340px] sm:h-[370px]"
              artClassName="h-[190px] sm:h-[205px]"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

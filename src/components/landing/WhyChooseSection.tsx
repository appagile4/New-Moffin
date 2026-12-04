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
  cardClassName = "min-h-[clamp(250px,38vh,360px)] lg:h-[clamp(300px,44vh,415px)]",
  artClassName = "h-[clamp(125px,24vh,225px)]",
}: {
  item: BentoFeatureItem;
  cardClassName?: string;
  artClassName?: string;
}) {
  const isTextTop = item.variant === "top-text";

  return (
    <article
      className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200/60 p-[clamp(1.25rem,2.6vw,1.75rem)] transition-transform duration-300 hover:-translate-y-1 ${cardClassName}`}
      style={{ background: item.gradient }}
    >
      {isTextTop ? (
        <>
          <div className="relative z-20">
            <h3 className="text-[clamp(1.12rem,1.65vw,1.35rem)] font-bold tracking-tight text-[#0A0E1A]">
              {item.title}
            </h3>
            <p className="mt-2 text-[13.5px] leading-[1.6] text-slate-600">
              {item.description}
            </p>
          </div>
          <BentoCardArtwork
            src={item.image}
            alt={item.title}
            className={`mt-3 -mb-2 w-full ${artClassName}`}
          />
        </>
      ) : (
        <>
          <BentoCardArtwork
            src={item.image}
            alt={item.title}
            className={`-mt-2 mb-3 w-full ${artClassName}`}
          />
          <div className="relative z-20">
            <h3 className="text-[clamp(1.12rem,1.65vw,1.35rem)] font-bold tracking-tight text-[#0A0E1A]">
              {item.title}
            </h3>
            <p className="mt-2 text-[13.5px] leading-[1.6] text-slate-600">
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
      className="relative overflow-hidden bg-white pt-[clamp(3.25rem,8vh,7rem)] pb-[clamp(2.5rem,6.5vh,5.5rem)]"
    >
      {/* Top-left delicate orbit decoration matching screenshot */}
      <OrbitRings
        stroke="rgba(59, 40, 255, 0.28)"
        className="absolute -left-24 -top-24 h-[clamp(240px,36vmin,360px)] w-[clamp(240px,36vmin,360px)]"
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

      <div className="landing-container relative z-10">
        {/* Heading split row */}
        <div className="mb-[clamp(1.75rem,4vh,3.25rem)] flex flex-col justify-between gap-4 sm:gap-6 md:flex-row md:items-end">
          <div className="relative">
            <h2 className="fluid-section-title font-bold tracking-tight text-[#0B1021]">
              Why Choose
              <br />
              M<span className="relative inline-block">
                o
                <span className="absolute -top-2 sm:-top-2.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#0B1021]" />
              </span>
              finn
            </h2>
          </div>

          <p className="max-w-lg text-[14px] leading-[1.65] text-slate-600">
            {WHY_CHOOSE_DESCRIPTION}
          </p>
        </div>

        {/* Row 1: 3 Equal Bento Cards */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 lg:gap-7">
          {rowOne.map((item) => (
            <StandardBentoCard key={item.id} item={item} />
          ))}
        </div>

        {/* Row 2: Wide Security Card (7 cols) + Integration Card (5 cols) */}
        <div className="mt-5 sm:mt-6 lg:mt-7 grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-12 lg:gap-7">
          {/* Wide Card: Security & Compliance */}
          <article
            className="relative flex min-h-[clamp(250px,36vh,320px)] flex-col justify-between overflow-hidden rounded-xl border border-slate-200/60 p-[clamp(1.25rem,2.8vw,2rem)] transition-transform duration-300 hover:-translate-y-1 lg:col-span-7 lg:h-[clamp(285px,40vh,370px)]"
            style={{ background: securityCard.gradient }}
          >
            <OrbitRings
              stroke="rgba(59, 130, 246, 0.22)"
              className="absolute right-4 -bottom-24 h-[clamp(220px,34vmin,360px)] w-[clamp(220px,34vmin,360px)]"
            />
            <FourPointStar
              size={12}
              color="#2DD4E8"
              className="pointer-events-none absolute right-24 top-16"
            />
            <div className="relative z-20 lg:max-w-sm xl:max-w-md">
              <h3 className="text-[clamp(1.12rem,1.65vw,1.35rem)] font-bold tracking-tight text-[#0A0E1A]">
                {securityCard.title}
              </h3>
              <p className="mt-2.5 text-[13.5px] leading-[1.65] text-slate-600">
                {securityCard.description}
              </p>
            </div>

            <div className="pointer-events-none relative z-10 mt-4 flex justify-center sm:justify-end lg:mt-0 lg:block">
              <img
                src={securityCard.image}
                alt={securityCard.title}
                loading="lazy"
                className="h-[clamp(135px,24vh,210px)] w-auto object-contain drop-shadow-[0_14px_24px_rgba(38,33,243,0.14)] lg:absolute lg:-bottom-10 lg:right-4 xl:right-8 lg:h-[clamp(190px,29vh,265px)]"
              />
            </div>
          </article>

          {/* Narrower Card: Seamless Integration */}
          <div className="lg:col-span-5">
            <StandardBentoCard
              item={integrationCard}
              cardClassName="min-h-[clamp(250px,36vh,320px)] lg:h-[clamp(285px,40vh,370px)]"
              artClassName="h-[clamp(120px,22vh,205px)]"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

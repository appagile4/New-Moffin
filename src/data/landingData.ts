export interface NavLinkItem {
  label: string;
  href: string;
}

export interface HeroFeatureItem {
  id: string;
  title: string;
  icon: "shield" | "refresh" | "globe";
}

export interface BentoFeatureItem {
  id: string;
  title: string;
  description: string;
  image: string;
  variant: "top-art" | "top-text" | "wide-left";
  gradient: string;
}

export interface GlobalStatItem {
  id: string;
  value: string;
  label: string;
}

export interface ServiceOfferItem {
  id: string;
  tabLabel: string;
  title: string;
  description: string;
  bullets: string[];
  image: string;
  layout: "image-right" | "image-left";
  visualType?: "image" | "logos";
}

export interface TailoredSegmentItem {
  id: "enterprise" | "smb";
  tabLabel: string;
  heading: string;
  description: string;
  bullets: string[];
}

export interface IndustryCardItem {
  id: string;
  title: string;
  image: string;
  badges: ("Enterprise" | "SMB")[];
}

export interface CustomerStoryItem {
  id: string;
  brand: string;
  rating: string;
  quote: string;
  date: string;
}

export interface NewsArticleItem {
  id: string;
  author?: string;
  date: string;
  title: string;
  excerpt: string;
  fullText: string;
  image: string;
}

export const NAV_LINKS: NavLinkItem[] = [
  { label: "Our Business", href: "#business" },
  { label: "Services & Solutions", href: "#solutions" },
  { label: "Industries", href: "#industries" },
  { label: "Why Mofinn", href: "#why-mofinn" },
];

export const HERO_FEATURES_LEFT: HeroFeatureItem[] = [
  {
    id: "unified-left",
    title: "Reduce operational overhead with one unified platform",
    icon: "shield",
  },
  {
    id: "recover-left",
    title: "Recover failed payments and reduce involuntary churn",
    icon: "refresh",
  },
  {
    id: "scale-global",
    title: "Scale globally without adding operational complexity",
    icon: "globe",
  },
];

export const HERO_FEATURES_RIGHT: HeroFeatureItem[] = [
  {
    id: "unified-right",
    title: "Reduce operational overhead with one unified platform",
    icon: "shield",
  },
  {
    id: "recover-right",
    title: "Recover failed payments and reduce involuntary churn",
    icon: "refresh",
  },
];

export const WHY_CHOOSE_DESCRIPTION =
  "In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.";

export const WHY_CHOOSE_ITEMS: BentoFeatureItem[] = [
  {
    id: "ignite-growth",
    title: "Ignite Growth",
    description:
      "In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.",
    image: "/images/landing/bento-growth.png",
    variant: "top-art",
    gradient:
      "linear-gradient(145deg, #E8F6FF 0%, #F1F5FF 55%, #ECE6FF 100%)",
  },
  {
    id: "dedicated-support",
    title: "Dedicated Support",
    description:
      "In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.",
    image: "/images/landing/bento-support.png",
    variant: "top-text",
    gradient:
      "linear-gradient(145deg, #ECFAFE 0%, #F3F8FF 55%, #E6F8FC 100%)",
  },
  {
    id: "transparent-pricing",
    title: "Transparent Pricing Models",
    description:
      "In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.",
    image: "/images/landing/bento-pricing.png",
    variant: "top-art",
    gradient:
      "linear-gradient(145deg, #ECEBFF 0%, #F4F2FF 55%, #E7F5FF 100%)",
  },
  {
    id: "security-compliance",
    title: "Security & Compliance",
    description:
      "In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.",
    image: "/images/landing/bento-security.png",
    variant: "wide-left",
    gradient:
      "linear-gradient(135deg, #ECFAFE 0%, #F3F6FF 60%, #F1EEFF 100%)",
  },
  {
    id: "seamless-integration",
    title: "Seamless Integration",
    description:
      "In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.",
    image: "/images/landing/bento-integration.png",
    variant: "top-art",
    gradient:
      "linear-gradient(145deg, #EBE9FF 0%, #F5F4FF 55%, #F8FAFC 100%)",
  },
];

export const GLOBAL_STATS: GlobalStatItem[] = [
  { id: "years", value: "30", label: "years of payment experience" },
  { id: "volume", value: "$167B", label: "in annualised transaction volume" },
  { id: "methods", value: "260+", label: "supported payment types" },
  { id: "currencies", value: "48", label: "currencies" },
];

export const SERVICE_OFFERS: ServiceOfferItem[] = [
  {
    id: "card-processing",
    tabLabel: "Card Processing",
    title: "Card Processing",
    description:
      "In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.",
    bullets: [
      "One platform. Infinite satisfaction.",
      "Recurring payments made easy.",
      "Risk, compliance and fraud detection for your business.",
      "Real-time payments for the real world.",
    ],
    image: "/images/landing/credit-cards-3d.png",
    layout: "image-right",
  },
  {
    id: "wallets",
    tabLabel: "Wallets",
    title: "Wallets",
    description:
      "Enable one-tap digital wallet checkouts globally with instant balance settlement, stored payment credentials, and higher conversion rates across web and mobile.",
    bullets: [
      "One-click checkout built for mobile conversion.",
      "Global wallet acceptance with local settlement.",
      "Automated token lifecycle & chargeback protection.",
      "Instant payout routing to merchant accounts.",
    ],
    image: "/images/landing/service-wallets.png",
    layout: "image-left",
  },
  {
    id: "local-payment-methods",
    tabLabel: "Local Payment Methods",
    title: "Local Payment Methods",
    description:
      "Accept regional payment schemes, local transfers, and mobile rails trusted in 120+ markets through a single unified merchant integration.",
    bullets: [
      "260+ domestic and regional payment options.",
      "Dynamic checkout localization by buyer country.",
      "Single reconciliation ledger across currencies.",
      "Zero fragmented regional PSP contracts.",
    ],
    image: "/images/landing/logo-paypal.png",
    layout: "image-right",
    visualType: "logos",
  },
  {
    id: "cash-online",
    tabLabel: "Cash Online",
    title: "Cash Online",
    description:
      "Reach cash-preferring online shoppers with barcode and voucher payment flows backed by instant webhook settlement notifications.",
    bullets: [
      "Expand reach to unbanked and cash-first buyers.",
      "Zero card chargeback exposure on voucher sales.",
      "Instant digital barcode & reference generation.",
      "Nationwide retail partner acceptance network.",
    ],
    image: "/images/landing/service-cash-online.png",
    layout: "image-right",
  },
  {
    id: "pay-by-bank",
    tabLabel: "Pay by Bank",
    title: "Pay by Bank",
    description:
      "Collect authenticated account-to-account bank transfers with lower processing fees, instant confirmation, and zero card network overhead.",
    bullets: [
      "Direct bank-to-bank open banking settlement.",
      "Lower processing costs on high-ticket orders.",
      "Bank-grade SCA customer authentication built in.",
      "Real-time status webhooks and ledger sync.",
    ],
    image: "/images/landing/service-pay-by-bank.png",
    layout: "image-left",
  },
  {
    id: "pay-with-crypto",
    tabLabel: "Pay with Crypto",
    title: "Pay with Crypto",
    description:
      "Accept regulated digital assets while receiving predictable fiat settlements directly into your primary treasury currency without volatility exposure.",
    bullets: [
      "Instant fiat conversion with zero FX slippage.",
      "Support for major stablecoins and tokens.",
      "Automated KYT & AML compliance screening.",
      "Fast cross-border treasury settlement.",
    ],
    image: "/images/landing/service-pay-with-crypto.png",
    layout: "image-right",
  },
  {
    id: "payment-acceptance",
    tabLabel: "Payment Acceptance Optimization",
    title: "Payment Acceptance Optimization",
    description:
      "Unify web checkout, in-app SDKs, payment links, and high-availability gateways under one resilient orchestration layer.",
    bullets: [
      "Smart routing & cascading for 99.99% uptime.",
      "Hosted checkout, drop-in UI, or direct REST APIs.",
      "Unified multi-acquirer reporting & analytics.",
      "Automated retries recovering failed transactions.",
    ],
    image: "/images/landing/service-payment-acceptance.png",
    layout: "image-right",
  },
  {
    id: "ecommerce-solutions",
    tabLabel: "eCommerce Solutions",
    title: "eCommerce Solutions",
    description:
      "Deliver frictionless omnichannel checkout experiences tailored for online storefronts, marketplaces, and high-volume digital retailers.",
    bullets: [
      "Pre-built cart plugins & customizable checkout UI.",
      "One-click repeat purchases with vaulted tokens.",
      "Local currency pricing to boost global conversion.",
      "Real-time inventory, refund & dispute workflows.",
    ],
    image: "/images/landing/service-ecommerce.png",
    layout: "image-left",
  },
  {
    id: "crypto-solutions",
    tabLabel: "Crypto Solutions",
    title: "Crypto Solutions",
    description:
      "Scale Web3 commerce and cross-border treasury flows with institutional liquidity, on-ramp/off-ramp APIs, and multi-chain settlement rails.",
    bullets: [
      "Seamless fiat-to-crypto on-ramp & off-ramp flows.",
      "Multi-chain wallet & stablecoin treasury rails.",
      "Real-time risk scoring and regulatory compliance.",
      "Automated settlement to local bank accounts.",
    ],
    image: "/images/landing/service-crypto-solutions.png",
    layout: "image-right",
  },
];

export const TAILORED_SEGMENTS: TailoredSegmentItem[] = [
  {
    id: "enterprise",
    tabLabel: "ENTERPRISE",
    heading: "Lift your ambition",
    description:
      "In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.",
    bullets: [
      "Global payment processing",
      "Alternative payment methods",
      "Multicurrency and cross-border payments",
    ],
  },
  {
    id: "smb",
    tabLabel: "SMALL & MEDIUM BUSINESS",
    heading: "Accelerate your growth",
    description:
      "Launch faster with plug-and-play merchant onboarding, transparent settlement schedules, and unified payout tools built for scaling digital businesses.",
    bullets: [
      "Fast onboarding & no-code payment links",
      "Real-time payout & commission visibility",
      "Built-in fraud screening & dispute protection",
    ],
  },
];

export const INDUSTRIES_LIST: IndustryCardItem[] = [
  {
    id: "financial-services",
    title: "Financial Services",
    image: "/images/landing/ind-financial.jpg",
    badges: ["Enterprise", "SMB"],
  },
  {
    id: "igaming",
    title: "iGaming",
    image: "/images/landing/ind-igaming.png",
    badges: ["Enterprise", "SMB"],
  },
  {
    id: "retails",
    title: "Retails",
    image: "/images/landing/ind-retail.png",
    badges: ["Enterprise", "SMB"],
  },
  {
    id: "video-gaming",
    title: "Video Gaming",
    image: "/images/landing/ind-videogaming.jpg",
    badges: ["Enterprise", "SMB"],
  },
  {
    id: "travel-airlines",
    title: "Travel & Airlines",
    image: "/images/landing/ind-travel.png",
    badges: ["Enterprise", "SMB"],
  },
  {
    id: "charities-non-profits",
    title: "Charities & Non-Profits",
    image: "/images/landing/ind-charities.png",
    badges: ["Enterprise", "SMB"],
  },
  {
    id: "crypto",
    title: "Crypto",
    image: "/images/landing/ind-crypto.png",
    badges: ["Enterprise"],
  },
  {
    id: "forex",
    title: "Forex",
    image: "/images/landing/ind-forex.png",
    badges: ["Enterprise"],
  },
];

export const CUSTOMER_STORIES: CustomerStoryItem[] = [
  {
    id: "story-1",
    brand: "Canon",
    rating: "4.8 +",
    quote:
      "“In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.”",
    date: "24 Aug, 2024",
  },
  {
    id: "story-2",
    brand: "Canon",
    rating: "4.8 +",
    quote:
      "“In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.”",
    date: "24 Aug, 2024",
  },
  {
    id: "story-3",
    brand: "Canon",
    rating: "4.8 +",
    quote:
      "“In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.”",
    date: "24 Aug, 2024",
  },
  {
    id: "story-4",
    brand: "Canon",
    rating: "4.9 +",
    quote:
      "“Mofinn unified our global settlement rails across 40+ markets, improving authorization rates and eliminating reconciliation friction for our finance teams.”",
    date: "12 Sep, 2024",
  },
];

export const NEWS_INSIGHTS: NewsArticleItem[] = [
  {
    id: "news-1",
    author: "Olek Slavaka",
    date: "28th Sept, 2030",
    title:
      "Best Gaming Platform in 2026, World #10 platform, Selling opportunities with Risk Management...",
    excerpt:
      "Best Gaming Platform in 2026, World #10 platform, Selling opportunities with Risk Management..",
    fullText:
      "Modern high-velocity commerce demands resilient acquiring, multi-rail payment orchestration, and predictive fraud scoring. Mofinn connects global merchants to instant local payment methods and transparent risk controls so high-growth platforms convert more buyers while keeping chargebacks near zero.",
    image: "/images/landing/news-1.jpg",
  },
  {
    id: "news-2",
    date: "28th Sept, 2030",
    title:
      "Best Gaming Platform in 2026, World #10 platform, Selling opportunities with Risk Management...",
    excerpt:
      "Best Gaming Platform in 2026, World #10 platform, Selling opportunities with Risk Management..",
    fullText:
      "Contactless tap-to-pay and omnichannel settlement allow retail and digital platforms to bridge online and offline payment flows through one real-time ledger. Learn how unified settlement rails shorten payout cycles from days to seconds.",
    image: "/images/landing/news-2.svg",
  },
  {
    id: "news-3",
    date: "28th Sept, 2030",
    title:
      "Best Gaming Platform in 2026, World #10 platform, Selling opportunities with Risk Management...",
    excerpt:
      "Best Gaming Platform in 2026, World #10 platform, Selling opportunities with Risk Management..",
    fullText:
      "Cross-border merchants increasingly adopt regulated digital currency settlement paired with instant local fiat payouts. Discover how Mofinn's compliance screening and treasury liquidity routing unlock 48+ currencies effortlessly.",
    image: "/images/landing/news-3.jpg",
  },
];

export interface ServicePageDetail {
  slug: string;
  title: string;
  eyebrow: string;
  headline: string;
  summary: string;
  image: string;
  isLogoShowcase?: boolean;
  metrics: Array<{ label: string; value: string }>;
  capabilities: Array<{ title: string; detail: string }>;
  integrationSteps: string[];
}

export interface IndustryPageDetail {
  slug: string;
  title: string;
  badges: ("Enterprise" | "SMB")[];
  image: string;
  headline: string;
  summary: string;
  painPointsSolved: string[];
  recommendedRails: string[];
  complianceStandards: string[];
}

export interface CareerOpening {
  id: string;
  title: string;
  department: string;
  location: string;
  type: string;
  summary: string;
}

export const SERVICE_PAGES: ServicePageDetail[] = [
  {
    slug: "card-processing",
    title: "Card Processing",
    eyebrow: "Global Card Acquiring",
    headline: "High-authorization global card processing with zero friction",
    summary:
      "Maximize authorization uplift across Visa, Mastercard, American Express, and domestic schemes with smart network tokenization, adaptive 3DS2, and real-time retry cascading.",
    image: "/images/landing/credit-cards-3d.png",
    metrics: [
      { label: "Authorization Uplift", value: "+3.8%" },
      { label: "Processing Uptime", value: "99.99%" },
      { label: "Settlement Currencies", value: "48+" },
    ],
    capabilities: [
      {
        title: "Network Tokenization",
        detail:
          "Automatically keep stored customer cards up to date to reduce involuntary subscription churn.",
      },
      {
        title: "Smart Cascading & Retries",
        detail:
          "Reroute soft declines seamlessly across secondary local acquirers in milliseconds.",
      },
      {
        title: "Predictive Risk Scoring",
        detail:
          "Machine-learning fraud guardrails tuned for card-not-present velocity and friendly fraud.",
      },
    ],
    integrationSteps: [
      "Connect one REST API or drop-in web/mobile SDK.",
      "Configure multi-acquirer routing rules and 3DS thresholds.",
      "Reconcile net payouts and fees in a single automated ledger.",
    ],
  },
  {
    slug: "wallets",
    title: "Wallets",
    eyebrow: "Digital & Mobile Wallets",
    headline: "One-tap global wallet acceptance built for mobile conversion",
    summary:
      "Enable Apple Pay, Google Pay, regional super-apps, and merchant-stored digital wallets in a single checkout session with instant balance confirmation.",
    image: "/images/landing/service-wallets.png",
    metrics: [
      { label: "Mobile Conversion Lift", value: "+27%" },
      { label: "Supported Wallets", value: "65+" },
      { label: "Checkout Latency", value: "<180ms" },
    ],
    capabilities: [
      {
        title: "Express Biometric Checkout",
        detail:
          "Remove manual card entry on mobile and desktop with instant wallet sheets.",
      },
      {
        title: "Automated Token Lifecycle",
        detail:
          "Zero manual renewal handling across multi-year recurring billing cycles.",
      },
      {
        title: "Local Settlement Routing",
        detail:
          "Collect in local buyer wallet balances and sweep cleanly into your treasury currency.",
      },
    ],
    integrationSteps: [
      "Toggle wallet rails from your merchant orchestration dashboard.",
      "Detect buyer device and region automatically at checkout.",
      "Track wallet approvals, refunds, and payouts in real time.",
    ],
  },
  {
    slug: "local-payment-methods",
    title: "Local Payment Methods",
    eyebrow: "260+ Domestic Rails",
    headline: "Sell locally in 120+ markets with trusted regional schemes",
    summary:
      "Connect Pix, Alipay, UPI, SEPA Instant, Play+, Konbini, and domestic bank transfers without incorporating regional entities or maintaining dozens of PSP integrations.",
    image: "/images/landing/logo-paypal.png",
    isLogoShowcase: true,
    metrics: [
      { label: "Payment Methods", value: "260+" },
      { label: "Markets Covered", value: "120+" },
      { label: "Unified Ledger", value: "1 API" },
    ],
    capabilities: [
      {
        title: "Geo-Aware Checkout Ordering",
        detail:
          "Dynamically surface each shopper's most trusted domestic payment options first.",
      },
      {
        title: "Unified Multi-Currency FX",
        detail:
          "Eliminate reconciliation complexity with transparent daily settlement reporting.",
      },
      {
        title: "Regional Compliance Included",
        detail:
          "Built-in KYC/AML screening tailored to country-specific clearing houses.",
      },
    ],
    integrationSteps: [
      "Enable regional APM bundles from Mofinn SuperAdmin.",
      "Render localized QR, redirect, or instant push flows dynamically.",
      "Receive standardized webhook confirmation events across every rail.",
    ],
  },
  {
    slug: "cash-online",
    title: "Cash Online",
    eyebrow: "Barcode & eCash Rails",
    headline: "Convert cash-preferring shoppers with guaranteed eCash vouchers",
    summary:
      "Expand addressable revenue in cash-heavy markets with scannable retail barcodes and prepaid voucher codes backed by zero chargeback exposure.",
    image: "/images/landing/service-cash-online.png",
    metrics: [
      { label: "Chargeback Exposure", value: "0%" },
      { label: "Retail Locations", value: "900K+" },
      { label: "Webhook Confirmation", value: "Instant" },
    ],
    capabilities: [
      {
        title: "Zero Chargeback Risk",
        detail:
          "Once funded over the counter at participating retail partners, funds are irrevocable.",
      },
      {
        title: "Digital Voucher Generation",
        detail:
          "Issue time-bound QR codes and printable references directly inside checkout.",
      },
      {
        title: "Real-Time Expiry & Reconciliation",
        detail:
          "Automated order release upon retail cashier settlement webhook.",
      },
    ],
    integrationSteps: [
      "Generate a cash payment voucher token via the Mofinn API.",
      "Customer scans the barcode at a local retail or convenience counter.",
      "Receive instant payment settlement confirmation via webhook.",
    ],
  },
  {
    slug: "pay-by-bank",
    title: "Pay by Bank",
    eyebrow: "Account-to-Account Rails",
    headline: "Authenticated open-banking and real-time account transfers",
    summary:
      "Bypass high interchange fees on large baskets and recurring top-ups with direct bank-to-bank open banking and real-time instant rails.",
    image: "/images/landing/service-pay-by-bank.png",
    metrics: [
      { label: "Processing Savings", value: "Up to 55%" },
      { label: "SCA Security", value: "Bank-Grade" },
      { label: "Settlement Speed", value: "Real-Time" },
    ],
    capabilities: [
      {
        title: "Bank-Authenticated Flow",
        detail:
          "Customers authorize transactions biometrically directly inside their banking app.",
      },
      {
        title: "High-Ticket Ready",
        detail:
          "Support larger B2B, travel, and trading deposits without card limit caps.",
      },
      {
        title: "Instant IBAN & UPI Confirmation",
        detail:
          "Real-time ledger updates with zero manual bank-statement matching.",
      },
    ],
    integrationSteps: [
      "Present the Mofinn bank selector or instant QR transfer modal.",
      "Shopper approves transfer via Strong Customer Authentication (SCA).",
      "Mofinn reconciles inbound funds and triggers fulfillment immediately.",
    ],
  },
  {
    slug: "pay-with-crypto",
    title: "Pay with Crypto",
    eyebrow: "Digital Asset Checkout",
    headline: "Accept regulated digital assets while settling cleanly in fiat",
    summary:
      "Unlock borderless global buyers paying in USDT, USDC, BTC, or ETH while receiving predictable fiat settlements straight into your operating bank account.",
    image: "/images/landing/service-pay-with-crypto.png",
    metrics: [
      { label: "Volatility Exposure", value: "0%" },
      { label: "FX Rate Lock", value: "15 Mins" },
      { label: "KYT Screening", value: "100%" },
    ],
    capabilities: [
      {
        title: "Guaranteed Fiat Settlement",
        detail:
          "Eliminate price volatility with instant spot conversion at checkout lock.",
      },
      {
        title: "Automated KYT Compliance",
        detail:
          "On-chain risk scoring protects merchants against sanctioned wallet flows.",
      },
      {
        title: "Fast Cross-Border Treasury",
        detail:
          "Settle T+0/T+1 across global banking corridors with minimal intermediary hops.",
      },
    ],
    integrationSteps: [
      "Enable stablecoin and token pay-in rails via checkout configuration.",
      "Customers complete on-chain transfers with guaranteed locked exchange rate.",
      "Mofinn handles KYT screening and credits fiat to your treasury ledger.",
    ],
  },
  {
    slug: "payment-acceptance-optimization",
    title: "Payment Acceptance Optimization",
    eyebrow: "Intelligent Orchestration",
    headline: "Turn failed transactions into recovered recurring revenue",
    summary:
      "Combine AI decline-code recovery, dynamic 3DS exemption routing, and real-time acquirer failover in one resilient orchestration control plane.",
    image: "/images/landing/service-payment-acceptance.png",
    metrics: [
      { label: "Recovered Declines", value: "31%" },
      { label: "Gateway Failover", value: "<50ms" },
      { label: "Rule Latency", value: "<12ms" },
    ],
    capabilities: [
      {
        title: "Adaptive 3DS Optimization",
        detail:
          "Route low-risk transactions smoothly through frictionless exemptions.",
      },
      {
        title: "Acquirer Health Monitoring",
        detail:
          "Automatically divert traffic away from degraded processor endpoints.",
      },
      {
        title: "Granular Decline Telemetry",
        detail:
          "Inspect raw issuer response codes and automated retry lift from SuperAdmin.",
      },
    ],
    integrationSteps: [
      "Connect primary and backup acquiring credentials under Mofinn.",
      "Define routing rules by BIN, currency, ticket size, and geography.",
      "Monitor approval uplift and cost savings continuously.",
    ],
  },
  {
    slug: "ecommerce-solutions",
    title: "eCommerce Solutions",
    eyebrow: "Digital Commerce Stack",
    headline: "Checkout, subscriptions, and global payouts for modern stores",
    summary:
      "Launch customizable checkout experiences with pre-built cart integrations, vaulted one-click reordering, local pricing, and unified omnichannel refunds.",
    image: "/images/landing/service-ecommerce.png",
    metrics: [
      { label: "Setup Time", value: "<1 Day" },
      { label: "Cart Drop Reduction", value: "-24%" },
      { label: "Supported Plugins", value: "18+" },
    ],
    capabilities: [
      {
        title: "Localized Cart Checkout",
        detail:
          "Present prices, taxes, and payment methods in the buyer's home currency.",
      },
      {
        title: "One-Click Vaulted Repeat Buys",
        detail:
          "Secure PCI-vaulted credentials shared seamlessly across web and native mobile.",
      },
      {
        title: "Automated Refund & Dispute Desk",
        detail:
          "Respond to chargebacks faster with rich order and fulfillment evidence.",
      },
    ],
    integrationSteps: [
      "Install Mofinn SDK or storefront plugin for immediate sandbox testing.",
      "Customize brand colors, currency display, and localized wallet ordering.",
      "Go live with full real-time analytics and instant payout scheduling.",
    ],
  },
  {
    slug: "crypto-solutions",
    title: "Crypto Solutions",
    eyebrow: "Web3 & Liquidity Rails",
    headline: "Enterprise on-ramp, off-ramp, and multi-chain liquidity APIs",
    summary:
      "Empower digital asset exchanges, wallets, and fintech platforms with compliant fiat-to-crypto ramps, instant bank payouts, and global treasury settlement.",
    image: "/images/landing/service-crypto-solutions.png",
    metrics: [
      { label: "Ramp Approval Rate", value: "94%+" },
      { label: "On/Off-Ramp Markets", value: "85+" },
      { label: "Compliance Engine", value: "KYT + KYC" },
    ],
    capabilities: [
      {
        title: "Embedded Fiat On/Off Ramps",
        detail:
          "Allow users to purchase or cash out tokens natively using cards, UPI, or bank transfers.",
      },
      {
        title: "Multi-Chain Treasury Liquidity",
        detail:
          "Route settlement liquidity seamlessly across stablecoin corridors and local fiat.",
      },
      {
        title: "Compliance & Sanctions Guardrails",
        detail:
          "Pre-built Travel Rule, KYC onboarding, and on-chain forensic checks.",
      },
    ],
    integrationSteps: [
      "Embed Mofinn On-Ramp widget or server-to-server liquidity endpoints.",
      "Configure supported networks, tokens, and local fiat payout rails.",
      "Manage risk alerts, FCFS liquidity vendors, and audits in SuperAdmin.",
    ],
  },
];

export const INDUSTRY_PAGES: IndustryPageDetail[] = [
  {
    slug: "retail",
    title: "Retail & eCommerce",
    badges: ["Enterprise", "SMB"],
    image: "/images/landing/ind-retail.png",
    headline: "Unified online, mobile, and in-store retail checkout",
    summary:
      "Deliver frictionless omnichannel shopping journeys with express wallets, localized payment methods, unified gift/voucher flows, and fast inventory reconciliation.",
    painPointsSolved: [
      "Eliminate fragmented online vs POS settlement reports.",
      "Lift mobile checkout conversion with Apple Pay, Google Pay, and Pix.",
      "Automate partial refunds, split shipments, and chargeback defense.",
    ],
    recommendedRails: ["Card Processing", "Wallets", "eCommerce Solutions", "Cash Online"],
    complianceStandards: ["PCI-DSS Level 1", "PSD2 SCA", "GDPR Data Privacy"],
  },
  {
    slug: "igaming",
    title: "iGaming",
    badges: ["Enterprise", "SMB"],
    image: "/images/landing/ind-igaming.png",
    headline: "Instant deposits and fast compliant player payouts",
    summary:
      "Give regulated gaming operators higher deposit approval rates, localized APMs like Play+ and instant bank transfers, and rapid player withdrawal rails.",
    painPointsSolved: [
      "Overcome strict issuer declines with MCC-tuned acquiring routes.",
      "Process player payouts in seconds via bank rails and wallets.",
      "Prevent bonus abuse and friendly fraud with device velocity signals.",
    ],
    recommendedRails: ["Local Payment Methods", "Pay by Bank", "Wallets", "Payment Acceptance Optimization"],
    complianceStandards: ["AML/CTF Verification", "Geo-Fencing Controls", "PCI-DSS Level 1"],
  },
  {
    slug: "video-gaming",
    title: "Video Gaming",
    badges: ["Enterprise", "SMB"],
    image: "/images/landing/ind-videogaming.jpg",
    headline: "Microtransactions, creator payouts, and global virtual economies",
    summary:
      "Monetize global player bases across PC, console, and mobile stores with prepaid cash vouchers, carrier/wallet billing, and microtransaction cost efficiency.",
    painPointsSolved: [
      "Reach unbanked teen and emerging-market gamers with Cash Online.",
      "Optimize small-ticket blended processing fees across 48+ currencies.",
      "Automate creator marketplace payouts to verified local banks.",
    ],
    recommendedRails: ["Cash Online", "Wallets", "Card Processing", "Local Payment Methods"],
    complianceStandards: ["Zero Chargeback Cash Rails", "Automated Tax/KYC Screening"],
  },
  {
    slug: "travel-airlines",
    title: "Travel & Airlines",
    badges: ["Enterprise", "SMB"],
    image: "/images/landing/ind-travel.png",
    headline: "High-value cross-border bookings with multi-currency settlement",
    summary:
      "Help OTAs, airlines, and hospitality brands capture international bookings in the traveler's home currency while simplifying BSP/supplier payouts.",
    painPointsSolved: [
      "Support multi-currency pricing and dynamic FX protection on long lead bookings.",
      "Accept high-ticket bookings reliably via Pay by Bank without card caps.",
      "Manage multi-party supplier split settlements cleanly.",
    ],
    recommendedRails: ["Card Processing", "Pay by Bank", "Local Payment Methods"],
    complianceStandards: ["PSD2 Travel Exemptions", "3DS 2.3 Enterprise Routing"],
  },
  {
    slug: "financial-services",
    title: "Financial Services",
    badges: ["Enterprise", "SMB"],
    image: "/images/landing/ind-financial.jpg",
    headline: "Regulated funding and payout rails for fintechs and lenders",
    summary:
      "Power account funding, loan repayments, wealth top-ups, and automated commission disbursements backed by enterprise RBAC and immutable audit logs.",
    painPointsSolved: [
      "Reconcile high-volume bank deposits with virtual ledger accounts.",
      "Enforce tiered commission payout rules and automated KYC document checks.",
      "Provide real-time webhook notifications across mobile and web portals.",
    ],
    recommendedRails: ["Pay by Bank", "Payment Acceptance Optimization", "Card Processing"],
    complianceStandards: ["ISO 27001", "Immutable Audit Trails", "Role-Based Access Control"],
  },
  {
    slug: "forex-crypto",
    title: "Forex & Crypto",
    badges: ["Enterprise"],
    image: "/images/landing/ind-forex.png",
    headline: "High-speed funding corridors for trading desks and digital assets",
    summary:
      "Connect global brokers and crypto exchanges to compliant card/APM deposits, FCFS local settlement queues, and automated stablecoin-to-fiat treasury rails.",
    painPointsSolved: [
      "Maintain uninterrupted deposit funding across high-volume market spikes.",
      "Integrate fiat on/off ramps alongside automated KYT screening.",
      "Monitor real-time liquidity allocation via Mofinn FCFS Queue Engine.",
    ],
    recommendedRails: ["Pay with Crypto", "Crypto Solutions", "Pay by Bank", "Payment Acceptance Optimization"],
    complianceStandards: ["KYT Transaction Monitoring", "FATF Travel Rule", "Tiered AML Limits"],
  },
  {
    slug: "charities-non-profits",
    title: "Charities & Non-Profits",
    badges: ["Enterprise", "SMB"],
    image: "/images/landing/ind-charities.png",
    headline: "Frictionless global donations with lower processing overhead",
    summary:
      "Turn first-time donors into recurring supporters worldwide with one-tap digital wallets, zero-fee bank transfers, and transparent fee reporting.",
    painPointsSolved: [
      "Support instant campaign spikes without gateway rate limits.",
      "Offer localized payment methods so international donors give smoothly.",
    ],
    recommendedRails: ["Wallets", "Pay by Bank", "Card Processing"],
    complianceStandards: ["PCI-DSS Level 1", "Automated Donor Receipt Metadata"],
  },
  {
    slug: "crypto",
    title: "Crypto",
    badges: ["Enterprise"],
    image: "/images/landing/ind-crypto.png",
    headline: "Compliant Web3 commerce & fiat treasury orchestration",
    summary:
      "Bridge on-chain liquidity and global fiat payouts seamlessly with KYT screening and instant bank settlements.",
    painPointsSolved: [
      "Eliminate fiat-on-ramp drop-off across international card issuers.",
      "Convert token collections to multi-currency operating reserves automatically.",
    ],
    recommendedRails: ["Crypto Solutions", "Pay with Crypto", "Pay by Bank"],
    complianceStandards: ["Automated KYT Screening", "KYC Verification"],
  },
  {
    slug: "forex",
    title: "Forex",
    badges: ["Enterprise"],
    image: "/images/landing/ind-forex.png",
    headline: "Multi-currency broker funding & instant client withdrawals",
    summary:
      "Scale cross-border brokerage operations with instant deposit rails, multi-bank payouts, and real-time FCFS settlement orchestration.",
    painPointsSolved: [
      "Route trader deposits and withdrawals to local banks in minutes.",
      "Track real-time vendor liquidity balances and commission tiers.",
    ],
    recommendedRails: ["Pay by Bank", "Payment Acceptance Optimization", "Local Payment Methods"],
    complianceStandards: ["Audit Trail Logging", "Multi-Tier Commission Controls"],
  },
];

export const CAREER_OPENINGS: CareerOpening[] = [
  {
    id: "staff-payments-architect",
    title: "Staff Payments Orchestration Engineer",
    department: "Core Infrastructure",
    location: "Dubai, UAE / Remote",
    type: "Full-Time",
    summary:
      "Architect low-latency routing pipelines, multi-acquirer failover, and real-time FCFS liquidity settlement across 48+ currencies.",
  },
  {
    id: "risk-fraud-lead",
    title: "Senior Fraud & KYT Compliance Strategist",
    department: "Risk & Trust",
    location: "London / Dubai Hybrid",
    type: "Full-Time",
    summary:
      "Lead chargeback reduction, predictive anomaly models, and global AML/KYT frameworks for enterprise merchants.",
  },
  {
    id: "developer-experience-eng",
    title: "Developer Experience & SDK Engineer",
    department: "Developer Hub",
    location: "Remote (EMEA / APAC)",
    type: "Full-Time",
    summary:
      "Craft crisp TypeScript/React Native SDKs, webhook tooling, and API sandboxes empowering thousands of merchant engineering teams.",
  },
  {
    id: "enterprise-solutions-mgr",
    title: "Enterprise Solutions Account Executive",
    department: "Global Revenue",
    location: "Dubai, UAE",
    type: "Full-Time",
    summary:
      "Partner with iGaming, retail, travel, and fintech leaders to modernize cross-border payment acceptance.",
  },
];

export const SUPPORT_FAQS: Array<{
  category: string;
  question: string;
  answer: string;
}> = [
  {
    category: "Onboarding & KYC",
    question: "How quickly can a merchant go live on Mofinn?",
    answer:
      "Sandbox API credentials are available immediately. Standard merchant KYC verification and acquiring activation typically complete within 24–72 business hours once registration documents are uploaded.",
  },
  {
    category: "Settlement & Payouts",
    question: "Which settlement currencies and payout frequencies are supported?",
    answer:
      "Mofinn supports 48+ settlement currencies with configurable T+0, T+1, or scheduled batch treasury payouts to verified corporate bank accounts and payment wallets.",
  },
  {
    category: "Security & Compliance",
    question: "How does Mofinn protect cardholder and wallet credentials?",
    answer:
      "All payment processing operates under PCI-DSS Level 1 security with network tokenization, adaptive 3DS2 authentication, KYT screening, and end-to-end TLS encryption.",
  },
  {
    category: "API & Webhooks",
    question: "How do real-time webhooks and Socket.IO portal events work?",
    answer:
      "Every payment, refund, and settlement state change triggers cryptographically signed HTTPS webhooks to your server and instant Socket.IO updates across connected vendor and SuperAdmin dashboards.",
  },
];

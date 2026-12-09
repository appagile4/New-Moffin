import bcrypt from "bcryptjs";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import jwt, { type SignOptions } from "jsonwebtoken";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import type { AuthenticatedBloggerContext } from "../middleware/bloggerAuthMiddleware.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import {
  APP_BUILD_CHUNK_SIZE_BYTES,
  APP_BUILD_MAX_CHUNK_UPLOAD_BYTES,
  MAX_APP_BUILD_BYTES,
  deleteChunkDir,
  deleteStoredAppBuildFile,
  ensureAppBuildsDir,
  ensureChunkDir,
  generateAppBuildDiskFilename,
  getSafeAppBuildExtension,
  hasStoredAppBuildFile,
  normalizeAppBuildOriginalName,
  purgeAllAppBuildFilesExcept,
  purgeExpiredChunkSessions,
  resolveSafeAppBuildPath,
  resolveSafeChunkDir,
} from "../utils/appBuildStorage.js";
import { uploadAssetToCloudinary } from "../utils/cloudinaryUpload.js";
import { logAction } from "./audit.service.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_ALLOWED_REGEX = /^[+]?[\d\s().-]{7,20}$/;
const NAME_LETTER_REGEX = /[a-zA-Z\u00C0-\u024F]/;
const VALID_INQUIRY_STATUSES = new Set(["new", "contacted", "qualified", "closed"]);
const VALID_POST_STATUSES = new Set(["draft", "published", "archived"]);
const VALID_REVIEW_STATUSES = new Set(["pending", "approved", "rejected"]);

const slugify = (input: string): string => {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || `article-${Date.now()}`;
};

const sanitizeSocialUrl = (raw: unknown, label: string): string => {
  const val = typeof raw === "string" ? raw.trim() : "";
  if (!val) return "";
  const lower = val.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("vbscript:")) {
    throw new AppError(`Invalid ${label} URL scheme.`, 400);
  }
  const normalized = /^https?:\/\//i.test(val) ? val : `https://${val}`;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Invalid protocol");
    }
    return parsed.toString();
  } catch {
    throw new AppError(`Please provide a valid URL for ${label}.`, 400);
  }
};

const ensureUniqueSlug = async (
  rawTitleOrSlug: string,
  excludePostId?: string
): Promise<string> => {
  const base = slugify(rawTitleOrSlug);
  let candidate = base;
  let counter = 2;

  while (true) {
    const existing = await prisma.blogPost.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing || existing.id === excludePostId) {
      return candidate;
    }
    candidate = `${base}-${counter}`;
    counter += 1;
  }
};

export const sanitizeBloggerRecord = (blogger: {
  id: string;
  name: string;
  email: string;
  bio: string;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdByAdminId: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { blogPosts: number };
}) => ({
  id: blogger.id,
  name: blogger.name,
  email: blogger.email,
  bio: blogger.bio,
  isActive: blogger.isActive,
  lastLoginAt: blogger.lastLoginAt,
  createdByAdminId: blogger.createdByAdminId,
  createdAt: blogger.createdAt,
  updatedAt: blogger.updatedAt,
  postCount: blogger._count?.blogPosts ?? undefined,
});

let seedWebsiteDefaultsPromise: Promise<void> | null = null;

export const seedWebsiteCmsDefaults = async (): Promise<void> => {
  if (!seedWebsiteDefaultsPromise) {
    seedWebsiteDefaultsPromise = (async () => {
      await prisma.websiteSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      instagramUrl: "https://instagram.com",
      threadsUrl: "https://threads.net",
      linkedinUrl: "https://linkedin.com",
      facebookUrl: "https://facebook.com",
      twitterUrl: "https://x.com",
      supportPhone: "+971 58 191 0073",
      supportEmail: "sales@mofinn.com",
      officeLocation:
        "Mofinn Global Payments HQ · Bin Dasmal Building 1, Office 80 Al Quoz Industrial First, Dubai - UAE",
    },
  });

  const postCount = await prisma.blogPost.count();
  if (postCount === 0) {
    const now = new Date();
    await prisma.blogPost.createMany({
      data: [
        {
          authorName: "Olek Slavaka",
          title:
            "Payment Orchestration & Risk Management for Global Commerce in 2026",
          slug: "payment-orchestration-risk-management-2026",
          category: "Payments",
          excerpt:
            "How unified acquiring, smart cascading, and real-time fraud controls boost conversion across global digital merchants.",
          content:
            "Modern high-velocity commerce demands resilient acquiring, multi-rail payment orchestration, and predictive fraud scoring.\n\nMofinn connects global merchants to instant local payment methods, smart cascading, and transparent risk controls so high-growth platforms convert more buyers while keeping chargebacks near zero.\n\nBy unifying cards, open banking, wallets, and cross-border payouts into one ledger, finance and engineering teams eliminate fragmented PSP contracts and gain real-time visibility into every settlement lifecycle.",
          coverImage: "/images/landing/news-1.jpg",
          readTime: "4 min read",
          status: "published",
          publishedAt: new Date(now.getTime() - 2 * 86400000),
          metaTitle:
            "Payment Orchestration & Risk Management in 2026 | Mofinn Insights",
          metaDescription:
            "Learn how Mofinn payment orchestration, smart routing, and real-time fraud prevention lift conversion rates across 48+ currencies.",
          focusKeyword: "payment orchestration",
          metaKeywords:
            "payment orchestration, fraud prevention, global acquiring, mofinn",
          ogTitle: "Payment Orchestration & Risk Management for Global Commerce",
          ogDescription:
            "Discover resilient acquiring and multi-rail orchestration with Mofinn.",
        },
        {
          authorName: "Mofinn Editorial",
          title:
            "Omnichannel Tap-to-Pay & Real-Time Treasury Settlement for Merchants",
          slug: "omnichannel-tap-to-pay-real-time-settlement",
          category: "FinTech",
          excerpt:
            "Bridging physical checkout terminals and digital wallets on a unified real-time settlement ledger.",
          content:
            "Contactless tap-to-pay and omnichannel settlement allow retail and digital platforms to bridge online and offline payment flows through one real-time ledger.\n\nLearn how unified settlement rails shorten payout cycles from days to seconds while preserving automated multi-currency reconciliation and PCI-DSS Level 1 security compliance.",
          coverImage: "/images/landing/news-2.svg",
          readTime: "3 min read",
          status: "published",
          publishedAt: new Date(now.getTime() - 5 * 86400000),
          metaTitle: "Omnichannel Tap-to-Pay & Instant Settlement | Mofinn Insights",
          metaDescription:
            "Explore how merchants unify POS tap-to-pay and online wallets with Mofinn real-time settlement infrastructure.",
          focusKeyword: "real-time settlement",
          metaKeywords: "tap to pay, omnichannel payments, real-time settlement",
          ogTitle: "Omnichannel Tap-to-Pay & Real-Time Settlement",
          ogDescription:
            "Shorten payout cycles from days to seconds with unified settlement rails.",
        },
        {
          authorName: "Mofinn Treasury Desk",
          title:
            "Regulated Crypto Settlement Paired with Instant Local Fiat Payouts",
          slug: "regulated-crypto-settlement-local-fiat-payouts",
          category: "Crypto",
          excerpt:
            "Unlocking 48+ settlement currencies with zero FX slippage, automated KYT screening, and treasury routing.",
          content:
            "Cross-border merchants increasingly adopt regulated digital currency settlement paired with instant local fiat payouts.\n\nDiscover how Mofinn's compliance screening, multi-chain liquidity routing, and instant bank payouts unlock 48+ currencies effortlessly without volatility exposure.",
          coverImage: "/images/landing/news-3.jpg",
          readTime: "5 min read",
          status: "published",
          publishedAt: new Date(now.getTime() - 8 * 86400000),
          metaTitle:
            "Regulated Crypto Settlement & Local Fiat Payouts | Mofinn",
          metaDescription:
            "Accept stablecoins and major digital assets while settling directly into fiat currency with Mofinn treasury rails.",
          focusKeyword: "crypto settlement",
          metaKeywords: "crypto payments, fiat payouts, kyt compliance, stablecoin",
          ogTitle: "Regulated Crypto Settlement with Instant Fiat Payouts",
          ogDescription:
            "Zero volatility crypto acceptance paired with local currency settlement.",
        },
      ],
    });
  }

  const reviewCount = await prisma.websiteReview.count();
  if (reviewCount === 0) {
    await prisma.websiteReview.createMany({
      data: [
        {
          reviewerName: "Canon Europe",
          companyName: "Canon",
          roleOrLocation: "Enterprise Retail",
          rating: 4.8,
          quote:
            "“In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.”",
          reviewType: "customer_story",
          status: "approved",
          displayDate: "24 Aug, 2024",
          reviewedByRole: "super_admin",
          reviewedAt: new Date(),
        },
        {
          reviewerName: "Canon Digital",
          companyName: "Canon",
          roleOrLocation: "Omnichannel Commerce",
          rating: 4.8,
          quote:
            "“In the experience economy, every payment is a moment that shapes how customers feel. Mofinn helps merchants deliver seamless, secure payment experiences that drive loyalty and growth.”",
          reviewType: "customer_story",
          status: "approved",
          displayDate: "24 Aug, 2024",
          reviewedByRole: "super_admin",
          reviewedAt: new Date(),
        },
        {
          reviewerName: "Canon Global Treasury",
          companyName: "Canon",
          roleOrLocation: "Cross-Border Settlement",
          rating: 4.9,
          quote:
            "“Mofinn unified our global settlement rails across 40+ markets, improving authorization rates and eliminating reconciliation friction for our finance teams.”",
          reviewType: "customer_story",
          status: "approved",
          displayDate: "12 Sep, 2024",
          reviewedByRole: "super_admin",
          reviewedAt: new Date(),
        },
        {
          reviewerName: "Canon Marketplace",
          companyName: "Canon",
          roleOrLocation: "Global Payments",
          rating: 4.8,
          quote:
            "“With instant FX routing and local payment acceptance, Mofinn shortened settlement times across every regional storefront we operate.”",
          reviewType: "customer_story",
          status: "approved",
          displayDate: "05 Oct, 2024",
          reviewedByRole: "super_admin",
          reviewedAt: new Date(),
        },
      ],
    });
  }
    })().catch((err) => {
      seedWebsiteDefaultsPromise = null;
      throw err;
    });
  }
  return seedWebsiteDefaultsPromise;
};

// -------------------- PUBLIC WEBSITE API --------------------

const serializeSettingsWithAppBuild = <
  T extends { appBuildFileName: string | null } | null,
>(
  settings: T
) => {
  if (!settings) return settings;
  return {
    ...settings,
    appBuildAvailable: hasStoredAppBuildFile(settings.appBuildFileName),
  };
};

export const getPublicWebsiteBundle = async () => {
  await seedWebsiteCmsDefaults();

  const [settings, blogs, reviews] = await Promise.all([
    prisma.websiteSettings.findUnique({ where: { id: "default" } }),
    prisma.blogPost.findMany({
      where: { status: "published" },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 12,
    }),
    prisma.websiteReview.findMany({
      where: { status: "approved", reviewType: "customer_story" },
      orderBy: [{ createdAt: "desc" }],
      take: 24,
    }),
  ]);

  return {
    settings: serializeSettingsWithAppBuild(settings),
    blogs,
    reviews,
  };
};

export const getPublicAppBuildMetadata = async () => {
  await seedWebsiteCmsDefaults();
  const settings = await prisma.websiteSettings.findUnique({
    where: { id: "default" },
  });
  const available = Boolean(
    settings?.appBuildFileName && hasStoredAppBuildFile(settings.appBuildFileName)
  );
  return {
    available,
    fileName: available
      ? settings?.appBuildOriginalName ?? settings?.appBuildFileName
      : null,
    version: available ? settings?.appBuildVersion ?? null : null,
    sizeBytes: available ? settings?.appBuildSizeBytes ?? null : null,
    mimeType: available ? settings?.appBuildMimeType ?? null : null,
    notes: available ? settings?.appBuildNotes ?? null : null,
    uploadedAt: available ? settings?.appBuildUploadedAt ?? null : null,
    downloadPath: available ? "/api/website/app-download" : null,
  };
};

export const getPublicAppBuildFileForDownload = async () => {
  await seedWebsiteCmsDefaults();
  const settings = await prisma.websiteSettings.findUnique({
    where: { id: "default" },
  });
  const filePath = resolveSafeAppBuildPath(settings?.appBuildFileName);
  if (!filePath || !hasStoredAppBuildFile(settings?.appBuildFileName)) {
    throw new AppError("No app build is currently available for download.", 404);
  }
  const ext = path.extname(filePath).toLowerCase() || ".apk";
  const downloadName = normalizeAppBuildOriginalName(
    settings?.appBuildOriginalName || `Mofinn-App${ext}`,
    ext
  );
  return {
    filePath,
    downloadName,
    mimeType:
      settings?.appBuildMimeType ||
      (ext === ".apk"
        ? "application/vnd.android.package-archive"
        : "application/octet-stream"),
    sizeBytes: settings?.appBuildSizeBytes ?? null,
    version: settings?.appBuildVersion ?? null,
  };
};

export const getPublicBlogs = async ({
  category,
  search,
}: {
  category?: string;
  search?: string;
}) => {
  await seedWebsiteCmsDefaults();

  const trimmedCat = category?.trim();
  const trimmedSearch = search?.trim();

  const blogs = await prisma.blogPost.findMany({
    where: {
      status: "published",
      ...(trimmedCat && trimmedCat.toLowerCase() !== "all"
        ? { category: { equals: trimmedCat, mode: "insensitive" } }
        : {}),
      ...(trimmedSearch
        ? {
            OR: [
              { title: { contains: trimmedSearch, mode: "insensitive" } },
              { excerpt: { contains: trimmedSearch, mode: "insensitive" } },
              { focusKeyword: { contains: trimmedSearch, mode: "insensitive" } },
              { authorName: { contains: trimmedSearch, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
  });

  return { blogs };
};

export const getPublicBlogBySlug = async (slug: string) => {
  await seedWebsiteCmsDefaults();

  const post = await prisma.blogPost.findFirst({
    where: { slug: slug.trim(), status: "published" },
    include: {
      reviews: {
        where: { status: "approved" },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!post) {
    throw new AppError("Blog article not found.", 404);
  }

  void prisma.blogPost
    .update({
      where: { id: post.id },
      data: { viewsCount: { increment: 1 } },
    })
    .catch(() => undefined);

  return { post };
};

export const submitPublicInquiry = async (payload: {
  fullName?: unknown;
  email?: unknown;
  phone?: unknown;
  company?: unknown;
  industry?: unknown;
  country?: unknown;
  selectedProducts?: unknown;
  monthlyVolume?: unknown;
  notes?: unknown;
  sourcePage?: unknown;
  ipAddress?: string | null;
}) => {
  const fullName =
    typeof payload.fullName === "string" ? payload.fullName.trim() : "";
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const phone = typeof payload.phone === "string" ? payload.phone.trim() : "";
  const company =
    typeof payload.company === "string" ? payload.company.trim() : "";
  const industry =
    typeof payload.industry === "string" ? payload.industry.trim() : "";
  const country =
    typeof payload.country === "string" ? payload.country.trim() : "";
  const monthlyVolume =
    typeof payload.monthlyVolume === "string"
      ? payload.monthlyVolume.trim()
      : "";
  const notes = typeof payload.notes === "string" ? payload.notes.trim() : "";
  const sourcePage =
    typeof payload.sourcePage === "string" && payload.sourcePage.trim()
      ? payload.sourcePage.trim()
      : "landing";

  if (!fullName || fullName.length < 2 || fullName.length > 80 || !NAME_LETTER_REGEX.test(fullName)) {
    throw new AppError("Please enter a valid full name (2–80 characters).", 400);
  }
  if (!email || email.length > 160 || !EMAIL_REGEX.test(email)) {
    throw new AppError("A valid email address is required.", 400);
  }
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (!PHONE_ALLOWED_REGEX.test(phone) || digits.length < 7 || digits.length > 15) {
      throw new AppError("Please enter a valid phone number (7–15 digits).", 400);
    }
  }
  if (company.length > 100) {
    throw new AppError("Company or merchant ID must not exceed 100 characters.", 400);
  }
  if (country.length > 80) {
    throw new AppError("Country must not exceed 80 characters.", 400);
  }
  if (sourcePage === "support" && notes.length < 10) {
    throw new AppError("Please describe your issue in at least 10 characters.", 400);
  }
  if (notes.length > 2000) {
    throw new AppError("Message or notes must not exceed 2000 characters.", 400);
  }

  const selectedProducts = Array.isArray(payload.selectedProducts)
    ? payload.selectedProducts
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.trim())
    : [];

  const inquiry = await prisma.websiteInquiry.create({
    data: {
      fullName,
      email,
      phone,
      company,
      industry,
      country,
      selectedProducts,
      monthlyVolume,
      notes,
      sourcePage,
      status: "new",
    },
  });

  await logAction({
    actor: email,
    actorRole: "system",
    action: "WEBSITE_INQUIRY_SUBMITTED",
    targetType: "WebsiteInquiry",
    targetId: inquiry.id,
    metadata: { company, industry, sourcePage, selectedProducts },
    ipAddress: payload.ipAddress ?? null,
  });

  emitRealtimeEvent({
    event: "website:inquiry_updated",
    payload: { action: "created", inquiryId: inquiry.id },
    includeAdmins: true,
  });

  return { inquiry };
};

export const submitPublicReview = async (payload: {
  reviewerName?: unknown;
  companyName?: unknown;
  roleOrLocation?: unknown;
  rating?: unknown;
  quote?: unknown;
  reviewType?: unknown;
  blogPostId?: unknown;
}) => {
  const reviewerName =
    typeof payload.reviewerName === "string" ? payload.reviewerName.trim() : "";
  const companyName =
    typeof payload.companyName === "string"
      ? payload.companyName.trim()
      : reviewerName;
  const roleOrLocation =
    typeof payload.roleOrLocation === "string"
      ? payload.roleOrLocation.trim()
      : "";
  const quote = typeof payload.quote === "string" ? payload.quote.trim() : "";
  const parsedRating = Number(payload.rating ?? 5);
  const rating = Number.isFinite(parsedRating)
    ? Math.min(5, Math.max(1, Number(parsedRating.toFixed(1))))
    : 5;
  const reviewType =
    payload.reviewType === "article_review" ? "article_review" : "customer_story";
  const blogPostId =
    typeof payload.blogPostId === "string" && payload.blogPostId.trim()
      ? payload.blogPostId.trim()
      : null;

  if (
    !reviewerName ||
    reviewerName.length < 2 ||
    reviewerName.length > 80 ||
    !NAME_LETTER_REGEX.test(reviewerName)
  ) {
    throw new AppError("Please enter a valid name (2–80 characters).", 400);
  }
  if (companyName.length > 100 || roleOrLocation.length > 100) {
    throw new AppError("Company and role fields must not exceed 100 characters.", 400);
  }
  if (!quote || quote.length < 10 || quote.length > 800) {
    throw new AppError("Review comment must be between 10 and 800 characters.", 400);
  }

  const displayDate = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const review = await prisma.websiteReview.create({
    data: {
      reviewerName,
      companyName: companyName || reviewerName,
      roleOrLocation,
      rating,
      quote,
      reviewType,
      blogPostId,
      status: "pending",
      displayDate,
    },
  });

  emitRealtimeEvent({
    event: "website:review_updated",
    payload: { action: "created", reviewId: review.id },
    includeAdmins: true,
    includeBloggers: true,
  });

  return { review };
};

// -------------------- SUPERADMIN WEBSITE CMS --------------------

export const adminGetWebsiteOverview = async () => {
  await seedWebsiteCmsDefaults();

  const [settings, inquiries, bloggers, blogs, reviews] = await Promise.all([
    prisma.websiteSettings.findUnique({ where: { id: "default" } }),
    prisma.websiteInquiry.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.bloggerAccount.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        bio: true,
        isActive: true,
        lastLoginAt: true,
        createdByAdminId: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { blogPosts: true } },
      },
    }),
    prisma.blogPost.findMany({
      orderBy: [{ updatedAt: "desc" }],
      select: {
        id: true,
        title: true,
        slug: true,
        category: true,
        authorName: true,
        status: true,
        viewsCount: true,
        metaTitle: true,
        focusKeyword: true,
        publishedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.websiteReview.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        blogPost: { select: { id: true, title: true, slug: true } },
      },
    }),
  ]);

  return {
    settings: serializeSettingsWithAppBuild(settings),
    inquiries,
    bloggers: bloggers.map(sanitizeBloggerRecord),
    blogs,
    reviews,
    summary: {
      totalInquiries: inquiries.length,
      newInquiries: inquiries.filter((i) => i.status === "new").length,
      totalBloggers: bloggers.length,
      activeBloggers: bloggers.filter((b) => b.isActive).length,
      totalBlogs: blogs.length,
      publishedBlogs: blogs.filter((b) => b.status === "published").length,
      pendingReviews: reviews.filter((r) => r.status === "pending").length,
    },
  };
};

export const adminUpdateInquiry = async (
  inquiryId: string,
  payload: { status?: unknown; adminNotes?: unknown },
  adminId: string
) => {
  const existing = await prisma.websiteInquiry.findUnique({
    where: { id: inquiryId },
  });
  if (!existing) {
    throw new AppError("Inquiry not found.", 404);
  }

  const nextStatus =
    typeof payload.status === "string" ? payload.status.trim() : existing.status;
  if (!VALID_INQUIRY_STATUSES.has(nextStatus)) {
    throw new AppError("Invalid inquiry status.", 400);
  }

  const adminNotes =
    typeof payload.adminNotes === "string"
      ? payload.adminNotes.trim()
      : existing.adminNotes;

  const inquiry = await prisma.websiteInquiry.update({
    where: { id: inquiryId },
    data: {
      status: nextStatus as "new" | "contacted" | "qualified" | "closed",
      adminNotes,
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "WEBSITE_INQUIRY_UPDATED",
    targetType: "WebsiteInquiry",
    targetId: inquiry.id,
    metadata: { status: nextStatus },
  });

  emitRealtimeEvent({
    event: "website:inquiry_updated",
    payload: { action: "updated", inquiryId: inquiry.id },
    includeAdmins: true,
  });

  return { inquiry };
};

export const adminDeleteInquiry = async (inquiryId: string, adminId: string) => {
  const existing = await prisma.websiteInquiry.findUnique({
    where: { id: inquiryId },
  });
  if (!existing) {
    throw new AppError("Inquiry not found.", 404);
  }

  await prisma.websiteInquiry.delete({ where: { id: inquiryId } });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "WEBSITE_INQUIRY_DELETED",
    targetType: "WebsiteInquiry",
    targetId: inquiryId,
  });

  emitRealtimeEvent({
    event: "website:inquiry_updated",
    payload: { action: "deleted", inquiryId },
    includeAdmins: true,
  });

  return { deletedId: inquiryId };
};

export const adminUpdateWebsiteSettings = async (
  payload: Record<string, unknown>,
  adminId: string
) => {
  await seedWebsiteCmsDefaults();

  const existing = await prisma.websiteSettings.findUnique({
    where: { id: "default" },
  });

  const instagramUrl =
    payload.instagramUrl !== undefined
      ? sanitizeSocialUrl(payload.instagramUrl, "Instagram")
      : existing?.instagramUrl ?? "";
  const threadsUrl =
    payload.threadsUrl !== undefined
      ? sanitizeSocialUrl(payload.threadsUrl, "Threads")
      : existing?.threadsUrl ?? "";
  const linkedinUrl =
    payload.linkedinUrl !== undefined
      ? sanitizeSocialUrl(payload.linkedinUrl, "LinkedIn")
      : existing?.linkedinUrl ?? "";
  const facebookUrl =
    payload.facebookUrl !== undefined
      ? sanitizeSocialUrl(payload.facebookUrl, "Facebook")
      : existing?.facebookUrl ?? "";
  const twitterUrl =
    payload.twitterUrl !== undefined
      ? sanitizeSocialUrl(payload.twitterUrl, "X / Twitter")
      : existing?.twitterUrl ?? "";

  const rawPhone =
    payload.supportPhone !== undefined
      ? typeof payload.supportPhone === "string"
        ? payload.supportPhone.trim()
        : ""
      : existing?.supportPhone ?? "+971 58 191 0073";

  if (!rawPhone) {
    throw new AppError("Support phone number is required.", 400);
  }
  const phoneDigits = rawPhone.replace(/\D/g, "");
  if (
    rawPhone.length > 32 ||
    !PHONE_ALLOWED_REGEX.test(rawPhone) ||
    phoneDigits.length < 7 ||
    phoneDigits.length > 15
  ) {
    throw new AppError("Please provide a valid support phone number (7–15 digits).", 400);
  }

  const rawEmail =
    payload.supportEmail !== undefined
      ? typeof payload.supportEmail === "string"
        ? payload.supportEmail.trim().toLowerCase()
        : ""
      : existing?.supportEmail ?? "sales@mofinn.com";

  if (!rawEmail || rawEmail.length > 160 || !EMAIL_REGEX.test(rawEmail)) {
    throw new AppError("Please provide a valid support email address.", 400);
  }

  const rawLocation =
    payload.officeLocation !== undefined
      ? typeof payload.officeLocation === "string"
        ? payload.officeLocation.trim()
        : ""
      : existing?.officeLocation ??
        "Mofinn Global Payments HQ · Bin Dasmal Building 1, Office 80 Al Quoz Industrial First, Dubai - UAE";

  if (!rawLocation || rawLocation.length < 5 || rawLocation.length > 240) {
    throw new AppError("Office address must be between 5 and 240 characters.", 400);
  }

  const settings = await prisma.websiteSettings.upsert({
    where: { id: "default" },
    update: {
      instagramUrl,
      threadsUrl,
      linkedinUrl,
      facebookUrl,
      twitterUrl,
      supportPhone: rawPhone,
      supportEmail: rawEmail,
      officeLocation: rawLocation,
      updatedBy: adminId,
    },
    create: {
      id: "default",
      instagramUrl,
      threadsUrl,
      linkedinUrl,
      facebookUrl,
      twitterUrl,
      supportPhone: rawPhone,
      supportEmail: rawEmail,
      officeLocation: rawLocation,
      updatedBy: adminId,
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "WEBSITE_SETTINGS_UPDATED",
    targetType: "WebsiteSettings",
    targetId: "default",
  });

  emitRealtimeEvent({
    event: "website:settings_updated",
    payload: { action: "updated" },
    includeAdmins: true,
    includePublicWebsite: true,
  });

  return { settings: serializeSettingsWithAppBuild(settings) };
};

const CHUNK_MANIFEST_FILE = "meta.json";

interface ChunkUploadManifest {
  uploadId: string;
  adminId: string;
  originalName: string;
  ext: string;
  fileSize: number;
  chunkSize: number;
  totalChunks: number;
  version: string | null;
  notes: string | null;
  createdAt: string;
}

const normalizeAppBuildMetadata = (payload: {
  version?: unknown;
  notes?: unknown;
}): { version: string | null; notes: string | null } => {
  const rawVersion =
    typeof payload.version === "string" ? payload.version.trim() : "";
  if (rawVersion.length > 40) {
    throw new AppError("Version label must be 40 characters or fewer.", 400);
  }

  const rawNotes =
    typeof payload.notes === "string" ? payload.notes.trim() : "";
  if (rawNotes.length > 500) {
    throw new AppError("Release notes must be 500 characters or fewer.", 400);
  }

  return {
    version: rawVersion || null,
    notes: rawNotes || null,
  };
};

const resolveAppBuildMimeType = (ext: string, fallbackMime?: string): string =>
  ext === ".apk"
    ? "application/vnd.android.package-archive"
    : fallbackMime || "application/octet-stream";

const commitAppBuildToSettings = async (params: {
  storedFileName: string;
  originalName: string;
  ext: string;
  sizeBytes: number;
  mimeType?: string;
  version: string | null;
  notes: string | null;
  adminId: string;
  uploadMode: "single" | "chunked";
}) => {
  const {
    storedFileName,
    originalName,
    ext,
    sizeBytes,
    mimeType,
    version,
    notes,
    adminId,
    uploadMode,
  } = params;

  await seedWebsiteCmsDefaults();

  const existing = await prisma.websiteSettings.findUnique({
    where: { id: "default" },
    select: { appBuildFileName: true },
  });
  const previousFileName = existing?.appBuildFileName ?? null;

  const cleanOriginalName = normalizeAppBuildOriginalName(originalName, ext);
  const resolvedMimeType = resolveAppBuildMimeType(ext, mimeType);

  const settings = await prisma.websiteSettings.update({
    where: { id: "default" },
    data: {
      appBuildFileName: storedFileName,
      appBuildOriginalName: cleanOriginalName,
      appBuildVersion: version,
      appBuildSizeBytes: sizeBytes,
      appBuildMimeType: resolvedMimeType,
      appBuildNotes: notes,
      appBuildUploadedAt: new Date(),
      updatedBy: adminId,
    },
  });

  // Remove the replaced build immediately after DB update commits, plus stale orphans
  if (previousFileName && previousFileName !== storedFileName) {
    await deleteStoredAppBuildFile(previousFileName);
  }
  await purgeAllAppBuildFilesExcept(storedFileName, { minAgeMs: 5_000 });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "WEBSITE_APP_BUILD_UPLOADED",
    targetType: "WebsiteSettings",
    targetId: "default",
    metadata: {
      fileName: cleanOriginalName,
      storedFileName,
      replacedFileName: previousFileName,
      version,
      sizeBytes,
      uploadMode,
    },
  });

  emitRealtimeEvent({
    event: "website:settings_updated",
    payload: {
      action: "app_build_uploaded",
      version,
      fileName: cleanOriginalName,
    },
    includeAdmins: true,
    includePublicWebsite: true,
  });

  return {
    settings: serializeSettingsWithAppBuild(settings),
    replacedPreviousBuild: Boolean(previousFileName),
  };
};

const getChunkPartPath = (chunkDir: string, chunkIndex: number): string =>
  path.join(chunkDir, `chunk-${String(chunkIndex).padStart(6, "0")}.part`);

const getExpectedChunkBytes = (
  manifest: Pick<ChunkUploadManifest, "fileSize" | "chunkSize" | "totalChunks">,
  chunkIndex: number
): number =>
  chunkIndex === manifest.totalChunks - 1
    ? manifest.fileSize - chunkIndex * manifest.chunkSize
    : manifest.chunkSize;

const readChunkSessionManifest = async (
  uploadId: string,
  adminId: string
): Promise<{ chunkDir: string; manifest: ChunkUploadManifest }> => {
  const chunkDir = resolveSafeChunkDir(uploadId);
  if (!chunkDir) {
    throw new AppError("Invalid chunk upload session id.", 400);
  }

  const manifestPath = path.join(chunkDir, CHUNK_MANIFEST_FILE);
  let rawJson: string;
  try {
    rawJson = await fs.promises.readFile(manifestPath, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      throw new AppError(
        "App build upload session was not found or has expired. Please restart the upload.",
        404
      );
    }
    throw err;
  }

  let manifest: ChunkUploadManifest;
  try {
    manifest = JSON.parse(rawJson) as ChunkUploadManifest;
  } catch {
    throw new AppError("Corrupted app build upload session metadata.", 400);
  }

  if (manifest.adminId !== adminId) {
    throw new AppError(
      "Upload session does not belong to the active administrator.",
      403
    );
  }

  return { chunkDir, manifest };
};

export const adminUploadWebsiteAppBuild = async (
  file: Express.Multer.File | undefined,
  payload: { version?: unknown; notes?: unknown },
  adminId: string
) => {
  if (!file || !file.filename) {
    throw new AppError(
      "Please select an app build file (.apk, .aab, .ipa, or .zip) to upload.",
      400
    );
  }

  try {
    if (!file.size || file.size <= 0) {
      throw new AppError("Uploaded app build file cannot be empty.", 400);
    }

    const ext = getSafeAppBuildExtension(file.originalname || file.filename);
    if (!ext) {
      throw new AppError(
        "Only .apk, .aab, .ipa, and .zip app build files are allowed.",
        400
      );
    }

    const metadata = normalizeAppBuildMetadata(payload);

    return await commitAppBuildToSettings({
      storedFileName: file.filename,
      originalName: file.originalname || file.filename,
      ext,
      sizeBytes: file.size,
      mimeType: file.mimetype,
      version: metadata.version,
      notes: metadata.notes,
      adminId,
      uploadMode: "single",
    });
  } catch (error) {
    await deleteStoredAppBuildFile(file.filename);
    throw error;
  }
};

export const initWebsiteAppBuildChunkSession = async (
  payload: {
    fileName?: unknown;
    fileSize?: unknown;
    totalChunks?: unknown;
    chunkSize?: unknown;
    version?: unknown;
    notes?: unknown;
  },
  adminId: string
) => {
  const originalName =
    typeof payload.fileName === "string" ? payload.fileName.trim() : "";
  if (!originalName) {
    throw new AppError(
      "Please select an app build file (.apk, .aab, .ipa, or .zip) to upload.",
      400
    );
  }

  const ext = getSafeAppBuildExtension(originalName);
  if (!ext) {
    throw new AppError(
      "Only .apk, .aab, .ipa, and .zip app build files are allowed.",
      400
    );
  }

  const fileSize = Number(payload.fileSize);
  if (!Number.isInteger(fileSize) || fileSize <= 0) {
    throw new AppError("Uploaded app build file cannot be empty.", 400);
  }
  if (fileSize > MAX_APP_BUILD_BYTES) {
    throw new AppError(
      "App build file exceeds the 250 MB maximum upload limit.",
      400
    );
  }

  let chunkSize = APP_BUILD_CHUNK_SIZE_BYTES;
  if (payload.chunkSize !== undefined && payload.chunkSize !== null) {
    chunkSize = Number(payload.chunkSize);
    if (
      !Number.isInteger(chunkSize) ||
      chunkSize <= 0 ||
      chunkSize > APP_BUILD_MAX_CHUNK_UPLOAD_BYTES
    ) {
      throw new AppError(
        "Invalid upload chunk size. Must be between 1 byte and 10 MB.",
        400
      );
    }
  }

  const totalChunks = Math.ceil(fileSize / chunkSize);
  if (totalChunks > 1000) {
    throw new AppError(
      "Chunk size is too small for this file size (maximum 1000 chunks).",
      400
    );
  }

  if (payload.totalChunks !== undefined && payload.totalChunks !== null) {
    const requestedTotalChunks = Number(payload.totalChunks);
    if (
      !Number.isInteger(requestedTotalChunks) ||
      requestedTotalChunks !== totalChunks
    ) {
      throw new AppError(
        `Invalid totalChunks value; expected ${totalChunks} for this file and chunk size.`,
        400
      );
    }
  }

  const metadata = normalizeAppBuildMetadata(payload);
  await purgeExpiredChunkSessions();

  const uploadId = crypto.randomUUID();
  const chunkDir = await ensureChunkDir(uploadId);
  const manifest: ChunkUploadManifest = {
    uploadId,
    adminId,
    originalName,
    ext,
    fileSize,
    chunkSize,
    totalChunks,
    version: metadata.version,
    notes: metadata.notes,
    createdAt: new Date().toISOString(),
  };

  await fs.promises.writeFile(
    path.join(chunkDir, CHUNK_MANIFEST_FILE),
    JSON.stringify(manifest),
    "utf8"
  );

  return {
    uploadId,
    chunkSize,
    totalChunks,
    fileSize,
    maxBytes: MAX_APP_BUILD_BYTES,
  };
};

export const saveWebsiteAppBuildChunk = async (
  uploadId: string,
  rawChunkIndex: unknown,
  file: Express.Multer.File | undefined,
  adminId: string
) => {
  if (!file || !file.buffer || file.size <= 0) {
    throw new AppError("Missing binary chunk payload.", 400);
  }

  const { chunkDir, manifest } = await readChunkSessionManifest(uploadId, adminId);

  const rawIndexStr =
    typeof rawChunkIndex === "number"
      ? String(rawChunkIndex)
      : typeof rawChunkIndex === "string"
        ? rawChunkIndex.trim()
        : "";
  const chunkIndex = rawIndexStr === "" ? NaN : Number(rawIndexStr);

  if (
    !Number.isInteger(chunkIndex) ||
    chunkIndex < 0 ||
    chunkIndex >= manifest.totalChunks
  ) {
    throw new AppError(
      `Invalid chunk index; expected 0 to ${manifest.totalChunks - 1}.`,
      400
    );
  }

  const expectedBytes = getExpectedChunkBytes(manifest, chunkIndex);
  if (file.size !== expectedBytes || file.buffer.length !== expectedBytes) {
    throw new AppError(
      `Chunk ${chunkIndex} size (${file.size} bytes) does not match expected ${expectedBytes} bytes.`,
      400
    );
  }

  const partPath = getChunkPartPath(chunkDir, chunkIndex);
  await fs.promises.writeFile(partPath, file.buffer);

  const now = new Date();
  await fs.promises.utimes(chunkDir, now, now).catch(() => undefined);

  return {
    uploadId,
    chunkIndex,
    receivedBytes: file.size,
    totalChunks: manifest.totalChunks,
  };
};

export const completeWebsiteAppBuildChunkSession = async (
  uploadId: string,
  payload: { version?: unknown; notes?: unknown },
  adminId: string
) => {
  const { chunkDir, manifest } = await readChunkSessionManifest(uploadId, adminId);

  const metadata = normalizeAppBuildMetadata({
    version: payload.version !== undefined ? payload.version : manifest.version,
    notes: payload.notes !== undefined ? payload.notes : manifest.notes,
  });

  const partPaths: string[] = [];
  for (let i = 0; i < manifest.totalChunks; i += 1) {
    const partPath = getChunkPartPath(chunkDir, i);
    const expectedBytes = getExpectedChunkBytes(manifest, i);
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(partPath);
    } catch {
      throw new AppError(
        `Missing uploaded chunk ${i + 1} of ${manifest.totalChunks}. Please retry the upload.`,
        400
      );
    }
    if (!stat.isFile() || stat.size !== expectedBytes) {
      throw new AppError(
        `Uploaded chunk ${i + 1} has an unexpected size. Please retry the upload.`,
        400
      );
    }
    partPaths.push(partPath);
  }

  await ensureAppBuildsDir();
  const storedFileName = generateAppBuildDiskFilename(manifest.ext);
  const targetPath = resolveSafeAppBuildPath(storedFileName);
  if (!targetPath) {
    throw new AppError("Failed to allocate target app build storage path.", 500);
  }

  try {
    const outHandle = await fs.promises.open(targetPath, "w");
    let assembledBytes = 0;
    try {
      for (const partPath of partPaths) {
        const chunkBuffer = await fs.promises.readFile(partPath);
        await outHandle.write(chunkBuffer);
        assembledBytes += chunkBuffer.length;
      }
    } finally {
      await outHandle.close();
    }

    if (assembledBytes !== manifest.fileSize) {
      throw new AppError(
        `Assembled build size (${assembledBytes} bytes) does not match expected (${manifest.fileSize} bytes).`,
        400
      );
    }

    return await commitAppBuildToSettings({
      storedFileName,
      originalName: manifest.originalName,
      ext: manifest.ext,
      sizeBytes: assembledBytes,
      version: metadata.version,
      notes: metadata.notes,
      adminId,
      uploadMode: "chunked",
    });
  } catch (error) {
    await deleteStoredAppBuildFile(storedFileName);
    throw error;
  } finally {
    await deleteChunkDir(uploadId);
  }
};

export const abortWebsiteAppBuildChunkSession = async (
  uploadId: string,
  adminId: string
) => {
  const chunkDir = resolveSafeChunkDir(uploadId);
  if (!chunkDir) {
    throw new AppError("Invalid chunk upload session id.", 400);
  }

  const manifestPath = path.join(chunkDir, CHUNK_MANIFEST_FILE);
  try {
    const rawJson = await fs.promises.readFile(manifestPath, "utf8");
    const manifest = JSON.parse(rawJson) as ChunkUploadManifest;
    if (manifest.adminId && manifest.adminId !== adminId) {
      throw new AppError(
        "Upload session does not belong to the active administrator.",
        403
      );
    }
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      await deleteChunkDir(uploadId);
      return { uploadId, deleted: false };
    }
  }

  await deleteChunkDir(uploadId);
  return { uploadId, deleted: true };
};

export const adminDeleteWebsiteAppBuild = async (adminId: string) => {
  await seedWebsiteCmsDefaults();
  const existing = await prisma.websiteSettings.findUnique({
    where: { id: "default" },
    select: { appBuildFileName: true, appBuildOriginalName: true },
  });

  const settings = await prisma.websiteSettings.update({
    where: { id: "default" },
    data: {
      appBuildFileName: null,
      appBuildOriginalName: null,
      appBuildVersion: null,
      appBuildSizeBytes: null,
      appBuildMimeType: null,
      appBuildNotes: null,
      appBuildUploadedAt: null,
      updatedBy: adminId,
    },
  });

  if (existing?.appBuildFileName) {
    await deleteStoredAppBuildFile(existing.appBuildFileName);
  }
  await purgeAllAppBuildFilesExcept(null);

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "WEBSITE_APP_BUILD_DELETED",
    targetType: "WebsiteSettings",
    targetId: "default",
    metadata: {
      deletedFileName:
        existing?.appBuildOriginalName ?? existing?.appBuildFileName ?? null,
    },
  });

  emitRealtimeEvent({
    event: "website:settings_updated",
    payload: { action: "app_build_deleted" },
    includeAdmins: true,
    includePublicWebsite: true,
  });

  return { settings: serializeSettingsWithAppBuild(settings) };
};

export const adminCreateBlogger = async (
  payload: {
    name?: unknown;
    email?: unknown;
    password?: unknown;
    bio?: unknown;
  },
  adminId: string
) => {
  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password =
    typeof payload.password === "string" ? payload.password.trim() : "";
  const bio = typeof payload.bio === "string" ? payload.bio.trim() : "";

  if (!name || name.length < 2) {
    throw new AppError("Blogger name is required.", 400);
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    throw new AppError("A valid blogger email address is required.", 400);
  }
  if (!password || password.length < 6) {
    throw new AppError("Blogger password must be at least 6 characters.", 400);
  }

  const existing = await prisma.bloggerAccount.findUnique({ where: { email } });
  if (existing) {
    throw new AppError("A blogger account with this email already exists.", 409);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const created = await prisma.bloggerAccount.create({
    data: {
      name,
      email,
      passwordHash,
      bio,
      isActive: true,
      createdByAdminId: /^[0-9a-f-]{36}$/i.test(adminId) ? adminId : null,
    },
    select: {
      id: true,
      name: true,
      email: true,
      bio: true,
      isActive: true,
      lastLoginAt: true,
      createdByAdminId: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { blogPosts: true } },
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "BLOGGER_ACCOUNT_CREATED",
    targetType: "BloggerAccount",
    targetId: created.id,
    metadata: { email, name },
  });

  emitRealtimeEvent({
    event: "website:blogger_updated",
    payload: { action: "created", bloggerId: created.id },
    includeAdmins: true,
  });

  return { blogger: sanitizeBloggerRecord(created) };
};

export const adminToggleBloggerStatus = async (
  bloggerId: string,
  isActive: boolean,
  adminId: string
) => {
  const existing = await prisma.bloggerAccount.findUnique({
    where: { id: bloggerId },
  });
  if (!existing) {
    throw new AppError("Blogger account not found.", 404);
  }

  const updated = await prisma.bloggerAccount.update({
    where: { id: bloggerId },
    data: { isActive },
    select: {
      id: true,
      name: true,
      email: true,
      bio: true,
      isActive: true,
      lastLoginAt: true,
      createdByAdminId: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { blogPosts: true } },
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: isActive ? "BLOGGER_ACTIVATED" : "BLOGGER_SUSPENDED",
    targetType: "BloggerAccount",
    targetId: bloggerId,
  });

  emitRealtimeEvent({
    event: "website:blogger_updated",
    payload: { action: "status", bloggerId, isActive },
    includeAdmins: true,
  });

  return { blogger: sanitizeBloggerRecord(updated) };
};

export const adminResetBloggerPassword = async (
  bloggerId: string,
  newPassword: string,
  adminId: string
) => {
  const password = newPassword.trim();
  if (password.length < 6) {
    throw new AppError("New password must be at least 6 characters.", 400);
  }

  const existing = await prisma.bloggerAccount.findUnique({
    where: { id: bloggerId },
  });
  if (!existing) {
    throw new AppError("Blogger account not found.", 404);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.bloggerAccount.update({
    where: { id: bloggerId },
    data: { passwordHash },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "BLOGGER_PASSWORD_RESET",
    targetType: "BloggerAccount",
    targetId: bloggerId,
  });

  return { reset: true };
};

export const moderateWebsiteReview = async ({
  reviewId,
  status,
  bloggerNote,
  actorId,
  actorRole,
}: {
  reviewId: string;
  status?: unknown;
  bloggerNote?: unknown;
  actorId: string;
  actorRole: "super_admin" | "blogger";
}) => {
  const existing = await prisma.websiteReview.findUnique({
    where: { id: reviewId },
  });
  if (!existing) {
    throw new AppError("Review not found.", 404);
  }

  const nextStatus =
    typeof status === "string" ? status.trim() : existing.status;
  if (!VALID_REVIEW_STATUSES.has(nextStatus)) {
    throw new AppError("Invalid review status.", 400);
  }

  const updated = await prisma.websiteReview.update({
    where: { id: reviewId },
    data: {
      status: nextStatus as "pending" | "approved" | "rejected",
      bloggerNote:
        typeof bloggerNote === "string"
          ? bloggerNote.trim()
          : existing.bloggerNote,
      reviewedById: actorId,
      reviewedByRole: actorRole,
      reviewedAt: new Date(),
    },
    include: {
      blogPost: { select: { id: true, title: true, slug: true } },
    },
  });

  await logAction({
    actor: actorId,
    actorRole,
    action: "WEBSITE_REVIEW_MODERATED",
    targetType: "WebsiteReview",
    targetId: reviewId,
    metadata: { status: nextStatus },
  });

  emitRealtimeEvent({
    event: "website:review_updated",
    payload: { action: "moderated", reviewId, status: nextStatus },
    includeAdmins: true,
    includeBloggers: true,
    includePublicWebsite: true,
  });

  return { review: updated };
};

export const deleteWebsiteReview = async (reviewId: string, actorId: string) => {
  const existing = await prisma.websiteReview.findUnique({
    where: { id: reviewId },
  });
  if (!existing) {
    throw new AppError("Review not found.", 404);
  }

  await prisma.websiteReview.delete({ where: { id: reviewId } });

  await logAction({
    actor: actorId,
    actorRole: "super_admin",
    action: "WEBSITE_REVIEW_DELETED",
    targetType: "WebsiteReview",
    targetId: reviewId,
  });

  emitRealtimeEvent({
    event: "website:review_updated",
    payload: { action: "deleted", reviewId },
    includeAdmins: true,
    includeBloggers: true,
    includePublicWebsite: true,
  });

  return { deletedId: reviewId };
};

// -------------------- BLOGGER PANEL --------------------

export const loginBlogger = async ({
  email,
  password,
}: {
  email?: unknown;
  password?: unknown;
}) => {
  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";
  const rawPassword = typeof password === "string" ? password : "";

  if (!normalizedEmail || !rawPassword) {
    throw new AppError("Email and password are required.", 400);
  }

  const blogger = await prisma.bloggerAccount.findUnique({
    where: { email: normalizedEmail },
    include: { _count: { select: { blogPosts: true } } },
  });

  if (!blogger) {
    throw new AppError("Invalid blogger credentials.", 401);
  }
  if (!blogger.isActive) {
    throw new AppError(
      "Your blogger account has been suspended. Contact a SuperAdmin.",
      403
    );
  }

  const matches = await bcrypt.compare(rawPassword, blogger.passwordHash);
  if (!matches) {
    throw new AppError("Invalid blogger credentials.", 401);
  }

  const updated = await prisma.bloggerAccount.update({
    where: { id: blogger.id },
    data: { lastLoginAt: new Date() },
    include: { _count: { select: { blogPosts: true } } },
  });

  const signOptions: SignOptions = {
    expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"],
  };

  const token = jwt.sign(
    {
      id: blogger.id,
      role: "blogger",
      email: blogger.email,
      name: blogger.name,
    },
    env.jwtSecret,
    signOptions
  );

  await logAction({
    actor: blogger.email,
    actorRole: "blogger",
    action: "BLOGGER_LOGIN",
    targetType: "BloggerAccount",
    targetId: blogger.id,
  });

  return {
    token,
    blogger: sanitizeBloggerRecord(updated),
  };
};

export const getBloggerDashboardBundle = async (
  blogger: AuthenticatedBloggerContext
) => {
  await seedWebsiteCmsDefaults();

  const [posts, reviews, account] = await Promise.all([
    prisma.blogPost.findMany({
      orderBy: [{ updatedAt: "desc" }],
      include: {
        author: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.websiteReview.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        blogPost: { select: { id: true, title: true, slug: true } },
      },
    }),
    prisma.bloggerAccount.findUnique({
      where: { id: blogger.id },
      select: {
        id: true,
        name: true,
        email: true,
        bio: true,
        isActive: true,
        lastLoginAt: true,
        createdByAdminId: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { blogPosts: true } },
      },
    }),
  ]);

  return {
    blogger: account ? sanitizeBloggerRecord(account) : blogger,
    posts,
    reviews,
    stats: {
      totalPosts: posts.length,
      publishedPosts: posts.filter((p) => p.status === "published").length,
      draftPosts: posts.filter((p) => p.status === "draft").length,
      totalReviews: reviews.length,
      pendingReviews: reviews.filter((r) => r.status === "pending").length,
      approvedReviews: reviews.filter((r) => r.status === "approved").length,
    },
  };
};

export const createBloggerPost = async (
  blogger: AuthenticatedBloggerContext,
  payload: Record<string, unknown>
) => {
  const title = typeof payload.title === "string" ? payload.title.trim() : "";
  if (!title || title.length < 4) {
    throw new AppError("Article title must be at least 4 characters.", 400);
  }

  const rawSlug =
    typeof payload.slug === "string" && payload.slug.trim()
      ? payload.slug.trim()
      : title;
  const slug = await ensureUniqueSlug(rawSlug);

  const statusInput =
    typeof payload.status === "string" ? payload.status.trim() : "draft";
  const status = VALID_POST_STATUSES.has(statusInput) ? statusInput : "draft";

  const content =
    typeof payload.content === "string" ? payload.content.trim() : "";
  const wordCount = content ? content.split(/\s+/).filter(Boolean).length : 0;
  const computedReadTime = `${Math.max(1, Math.ceil(wordCount / 180))} min read`;

  const created = await prisma.blogPost.create({
    data: {
      authorId: blogger.id,
      authorName:
        typeof payload.authorName === "string" && payload.authorName.trim()
          ? payload.authorName.trim()
          : blogger.name,
      title,
      slug,
      category:
        typeof payload.category === "string" && payload.category.trim()
          ? payload.category.trim()
          : "Payments",
      excerpt: typeof payload.excerpt === "string" ? payload.excerpt.trim() : "",
      content,
      coverImage:
        typeof payload.coverImage === "string" && payload.coverImage.trim()
          ? payload.coverImage.trim()
          : "/images/landing/news-1.jpg",
      readTime:
        typeof payload.readTime === "string" && payload.readTime.trim()
          ? payload.readTime.trim()
          : computedReadTime,
      status: status as "draft" | "published" | "archived",
      publishedAt: status === "published" ? new Date() : null,
      metaTitle:
        typeof payload.metaTitle === "string" ? payload.metaTitle.trim() : "",
      metaDescription:
        typeof payload.metaDescription === "string"
          ? payload.metaDescription.trim()
          : "",
      focusKeyword:
        typeof payload.focusKeyword === "string"
          ? payload.focusKeyword.trim()
          : "",
      metaKeywords:
        typeof payload.metaKeywords === "string"
          ? payload.metaKeywords.trim()
          : "",
      canonicalUrl:
        typeof payload.canonicalUrl === "string"
          ? payload.canonicalUrl.trim()
          : "",
      ogTitle: typeof payload.ogTitle === "string" ? payload.ogTitle.trim() : "",
      ogDescription:
        typeof payload.ogDescription === "string"
          ? payload.ogDescription.trim()
          : "",
      ogImage: typeof payload.ogImage === "string" ? payload.ogImage.trim() : "",
      noIndex: Boolean(payload.noIndex),
    },
    include: {
      author: { select: { id: true, name: true, email: true } },
    },
  });

  await logAction({
    actor: blogger.email,
    actorRole: "blogger",
    action: "BLOG_POST_CREATED",
    targetType: "BlogPost",
    targetId: created.id,
    metadata: { title, slug, status },
  });

  emitRealtimeEvent({
    event: "website:blog_updated",
    payload: { action: "created", postId: created.id, status },
    includeAdmins: true,
    includeBloggers: true,
    includePublicWebsite: true,
  });

  return { post: created };
};

export const updateBloggerPost = async (
  blogger: AuthenticatedBloggerContext,
  postId: string,
  payload: Record<string, unknown>
) => {
  const existing = await prisma.blogPost.findUnique({ where: { id: postId } });
  if (!existing) {
    throw new AppError("Blog post not found.", 404);
  }

  const nextTitle =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : existing.title;
  const rawSlug =
    typeof payload.slug === "string" && payload.slug.trim()
      ? payload.slug.trim()
      : existing.slug;
  const slug = await ensureUniqueSlug(rawSlug, postId);

  const statusInput =
    typeof payload.status === "string"
      ? payload.status.trim()
      : existing.status;
  if (!VALID_POST_STATUSES.has(statusInput)) {
    throw new AppError("Invalid blog post status.", 400);
  }

  const nextContent =
    typeof payload.content === "string" ? payload.content.trim() : existing.content;

  const updated = await prisma.blogPost.update({
    where: { id: postId },
    data: {
      authorId: existing.authorId ?? blogger.id,
      authorName:
        typeof payload.authorName === "string" && payload.authorName.trim()
          ? payload.authorName.trim()
          : existing.authorName,
      title: nextTitle,
      slug,
      category:
        typeof payload.category === "string" && payload.category.trim()
          ? payload.category.trim()
          : existing.category,
      excerpt:
        typeof payload.excerpt === "string"
          ? payload.excerpt.trim()
          : existing.excerpt,
      content: nextContent,
      coverImage:
        typeof payload.coverImage === "string"
          ? payload.coverImage.trim()
          : existing.coverImage,
      readTime:
        typeof payload.readTime === "string" && payload.readTime.trim()
          ? payload.readTime.trim()
          : existing.readTime,
      status: statusInput as "draft" | "published" | "archived",
      publishedAt:
        statusInput === "published"
          ? existing.publishedAt ?? new Date()
          : statusInput === "draft"
            ? null
            : existing.publishedAt,
      metaTitle:
        typeof payload.metaTitle === "string"
          ? payload.metaTitle.trim()
          : existing.metaTitle,
      metaDescription:
        typeof payload.metaDescription === "string"
          ? payload.metaDescription.trim()
          : existing.metaDescription,
      focusKeyword:
        typeof payload.focusKeyword === "string"
          ? payload.focusKeyword.trim()
          : existing.focusKeyword,
      metaKeywords:
        typeof payload.metaKeywords === "string"
          ? payload.metaKeywords.trim()
          : existing.metaKeywords,
      canonicalUrl:
        typeof payload.canonicalUrl === "string"
          ? payload.canonicalUrl.trim()
          : existing.canonicalUrl,
      ogTitle:
        typeof payload.ogTitle === "string"
          ? payload.ogTitle.trim()
          : existing.ogTitle,
      ogDescription:
        typeof payload.ogDescription === "string"
          ? payload.ogDescription.trim()
          : existing.ogDescription,
      ogImage:
        typeof payload.ogImage === "string"
          ? payload.ogImage.trim()
          : existing.ogImage,
      noIndex:
        typeof payload.noIndex === "boolean"
          ? payload.noIndex
          : existing.noIndex,
    },
    include: {
      author: { select: { id: true, name: true, email: true } },
    },
  });

  await logAction({
    actor: blogger.email,
    actorRole: "blogger",
    action: "BLOG_POST_UPDATED",
    targetType: "BlogPost",
    targetId: updated.id,
    metadata: { title: nextTitle, slug, status: statusInput },
  });

  emitRealtimeEvent({
    event: "website:blog_updated",
    payload: { action: "updated", postId: updated.id, status: statusInput },
    includeAdmins: true,
    includeBloggers: true,
    includePublicWebsite: true,
  });

  return { post: updated };
};

export const deleteBloggerPost = async (
  blogger: AuthenticatedBloggerContext,
  postId: string
) => {
  const existing = await prisma.blogPost.findUnique({ where: { id: postId } });
  if (!existing) {
    throw new AppError("Blog post not found.", 404);
  }

  await prisma.blogPost.delete({ where: { id: postId } });

  await logAction({
    actor: blogger.email,
    actorRole: "blogger",
    action: "BLOG_POST_DELETED",
    targetType: "BlogPost",
    targetId: postId,
  });

  emitRealtimeEvent({
    event: "website:blog_updated",
    payload: { action: "deleted", postId },
    includeAdmins: true,
    includeBloggers: true,
    includePublicWebsite: true,
  });

  return { deletedId: postId };
};

export const uploadBloggerCoverImage = async (file?: Express.Multer.File) => {
  if (!file?.buffer) {
    throw new AppError("Please select an image file to upload.", 400);
  }
  const uploaded = await uploadAssetToCloudinary(
    file.buffer,
    "moffin_blog/covers",
    file.mimetype
  );
  return {
    url: uploaded.secure_url,
    publicId: uploaded.public_id,
  };
};

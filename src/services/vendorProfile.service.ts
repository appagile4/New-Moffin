import type {
  Prisma,
  VendorDocumentStatus,
  VendorVerificationStatus,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  destroyCloudinaryAsset,
  extractCloudinaryPublicId,
  uploadAssetToCloudinary,
} from "../utils/cloudinaryUpload.js";
import {
  DEFAULT_COUNTRY,
  findCountryByDialCode,
  findCountryByIso,
  findCountryFromPhone,
  resolvePhoneWithCountry,
} from "../utils/countryCodes.js";
import {
  parsePaginationParams,
  sanitizeVendorRecord,
} from "../utils/vendorSanitizer.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";
import { recordVendorActivity } from "./financialAudit.service.js";
import { sendNotificationToUser } from "./pushNotification.service.js";
import { syncVendorToQueue } from "./fcfs.service.js";
import {
  backfillVendorSilverVAchievements,
  getKolkataDate,
  REQUIRED_SILVER_V_ACHIEVEMENTS,
} from "./tierCalculation.service.js";
import { getOrCreateVendorWallet } from "./wallet.service.js";

const buildVendorWithRelations = async (vendorId: string) => {
  await backfillVendorSilverVAchievements(vendorId);

  const vendor = await prisma.vendor.findUnique({
    where: { id: vendorId },
    include: {
      bankAccounts: {
        where: { isActive: true },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      },
      wallets: {
        where: { isActive: true },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      },
      documents: {
        orderBy: { createdAt: "desc" },
      },
      tierAchievements: {
        where: { isVerified: true },
        orderBy: [{ year: "desc" }, { month: "desc" }, { achievedAt: "desc" }],
      },
      financialWallet: true,
    },
  });

  if (!vendor) {
    throw new AppError("Vendor not found", 404);
  }
  return vendor;
};

export const getVendorProfileWithRelations = async (vendorId: string) => {
  const { year, month } = getKolkataDate();
  const [vendor, monthly] = await Promise.all([
    buildVendorWithRelations(vendorId),
    prisma.vendorMonthlyTier.findUnique({
      where: { vendorId_year_month: { vendorId, year, month } },
    }),
  ]);

  const safe = sanitizeVendorRecord(vendor);
  return {
    ...safe,
    requiredSilverVAchievements: REQUIRED_SILVER_V_ACHIEVEMENTS,
    currentTierName:
      monthly?.currentTierDisplayName ||
      monthly?.currentTierName ||
      safe.currentTierDisplayName ||
      safe.currentTier,
    currentTierDisplayName:
      monthly?.currentTierDisplayName ||
      monthly?.currentTierName ||
      safe.currentTierDisplayName ||
      safe.currentTier,
    commissionMode: monthly?.commissionMode ?? safe.commissionMode,
    effectiveCommissionRate:
      monthly?.effectiveCommissionRate ?? safe.effectiveCommissionRate,
    manualCommissionRate:
      monthly?.manualCommissionRate ?? safe.manualCommissionRate,
    manualCommissionReason:
      monthly?.manualCommissionReason ?? safe.manualCommissionReason,
    totalMonthlyTopUp: monthly?.totalTopUp ?? 0,
  };
};

export const updateVendorProfileDetails = async (
  vendorId: string,
  payload: {
    firstName?: unknown;
    lastName?: unknown;
    mobileNumber?: unknown;
    countryCode?: unknown;
    countryIso?: unknown;
    whatsappNumber?: unknown;
    whatsappCountryCode?: unknown;
    whatsappCountryIso?: unknown;
    telegramId?: unknown;
    profilePhoto?: unknown;
  },
  file?: { buffer: Buffer; mimetype?: string } | null
) => {
  const existing = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!existing) {
    throw new AppError("Vendor profile not found", 404);
  }

  const fallbackCountry =
    (existing.countryIso && findCountryByIso(existing.countryIso)) ||
    (existing.countryCode && findCountryByDialCode(existing.countryCode)) ||
    findCountryFromPhone(existing.mobileNumber) ||
    DEFAULT_COUNTRY;

  const updateData: Prisma.VendorUpdateInput = {};

  if (payload.firstName !== undefined) {
    const trimmed = String(payload.firstName).trim();
    if (!trimmed) {
      throw new AppError("firstName cannot be empty", 400);
    }
    updateData.firstName = trimmed;
  }

  if (payload.lastName !== undefined) {
    const trimmed = String(payload.lastName).trim();
    if (!trimmed) {
      throw new AppError("lastName cannot be empty", 400);
    }
    updateData.lastName = trimmed;
  }

  if (payload.telegramId !== undefined) {
    const trimmed = String(payload.telegramId ?? "").trim();
    updateData.telegramId = trimmed || null;
  }

  if (
    payload.mobileNumber !== undefined &&
    String(payload.mobileNumber).trim() !== ""
  ) {
    let resolvedMobile;
    try {
      resolvedMobile = resolvePhoneWithCountry({
        rawNumber: String(payload.mobileNumber),
        countryIso:
          typeof payload.countryIso === "string"
            ? payload.countryIso
            : undefined,
        countryCode:
          typeof payload.countryCode === "string"
            ? payload.countryCode
            : undefined,
        defaultCountry: fallbackCountry,
        label: "mobile number",
      });
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : "Invalid mobile number",
        400
      );
    }

    const conflict = await prisma.vendor.findFirst({
      where: {
        id: { not: vendorId },
        OR: [
          { mobileNumber: resolvedMobile.e164 },
          { mobileNumber: resolvedMobile.spaced },
          { mobileNumber: resolvedMobile.localDigits },
        ],
      },
      select: { id: true },
    });
    if (conflict) {
      throw new AppError(
        "Mobile number is already registered to another vendor",
        409
      );
    }

    updateData.mobileNumber = resolvedMobile.e164;
    updateData.localMobileNumber = resolvedMobile.localDigits;
    updateData.countryCode = resolvedMobile.country.dialCode;
    updateData.countryIso = resolvedMobile.country.iso2;
    updateData.countryName = resolvedMobile.country.name;
  }

  if (payload.whatsappNumber !== undefined) {
    const rawWa = String(payload.whatsappNumber ?? "").trim();
    if (rawWa) {
      const waFallback =
        (existing.whatsappCountryIso &&
          findCountryByIso(existing.whatsappCountryIso)) ||
        (existing.countryIso && findCountryByIso(existing.countryIso)) ||
        fallbackCountry;

      let resolvedWa;
      try {
        resolvedWa = resolvePhoneWithCountry({
          rawNumber: rawWa,
          countryIso:
            typeof payload.whatsappCountryIso === "string"
              ? payload.whatsappCountryIso
              : undefined,
          countryCode:
            typeof payload.whatsappCountryCode === "string"
              ? payload.whatsappCountryCode
              : undefined,
          defaultCountry: waFallback,
          label: "WhatsApp number",
        });
      } catch (err) {
        throw new AppError(
          err instanceof Error ? err.message : "Invalid WhatsApp number",
          400
        );
      }

      updateData.whatsappNumber = resolvedWa.e164;
      updateData.localWhatsappNumber = resolvedWa.localDigits;
      updateData.whatsappCountryCode = resolvedWa.country.dialCode;
      updateData.whatsappCountryIso = resolvedWa.country.iso2;
    } else {
      updateData.whatsappNumber = null;
      updateData.localWhatsappNumber = null;
      updateData.whatsappCountryCode = null;
      updateData.whatsappCountryIso = null;
    }
  }

  let uploadedPublicId: string | null = null;
  if (file?.buffer) {
    const uploaded = await uploadAssetToCloudinary(
      file.buffer,
      "moffin_vendors/profile_photos",
      file.mimetype
    );
    uploadedPublicId = uploaded.public_id;
    updateData.profilePhoto = uploaded.secure_url;
  } else if (payload.profilePhoto !== undefined) {
    const rawUrl = String(payload.profilePhoto ?? "").trim();
    updateData.profilePhoto = rawUrl || null;
  }

  try {
    await prisma.vendor.update({
      where: { id: vendorId },
      data: updateData,
    });
    await recordVendorActivity({
      vendorId,
      actorId: vendorId,
      actorRole: "vendor",
      eventType: "PROFILE_UPDATED",
      summary: `Vendor updated profile fields: ${Object.keys(updateData).join(", ")}`,
      entityType: "Vendor",
      entityId: vendorId,
      newValue: { updatedFields: Object.keys(updateData) },
    });
  } catch (err) {
    if (uploadedPublicId) {
      await destroyCloudinaryAsset(uploadedPublicId);
    }
    throw err;
  }

  if (
    uploadedPublicId &&
    existing.profilePhoto &&
    existing.profilePhoto !== updateData.profilePhoto
  ) {
    const oldId = extractCloudinaryPublicId(existing.profilePhoto);
    if (oldId) {
      await destroyCloudinaryAsset(oldId);
    }
  }

  return getVendorProfileWithRelations(vendorId);
};

// =============================================================================
// BANK ACCOUNTS CRUD
// =============================================================================

const notifyVendorPaymentMethodUpdated = (input: {
  vendorId: string;
  body: string;
  screen: "/Screens/vendor/bank-accounts" | "/Screens/vendor/wallets";
  data?: Record<string, unknown>;
}) => {
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: input.vendorId,
    category: "account",
    type: "payment_method_updated",
    title: "Payment Method Updated",
    body: input.body,
    screen: input.screen,
    channelId: "account_kyc",
    priority: "default",
    data: input.data,
  });
};

export const getVendorBankAccounts = async (vendorId: string) => {
  return prisma.vendorBankAccount.findMany({
    where: { vendorId, isActive: true },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
};

export const addVendorBankAccount = async (
  vendorId: string,
  payload: {
    accountNumber?: unknown;
    ifscCode?: unknown;
    bankName?: unknown;
    accountHolderName?: unknown;
    branchName?: unknown;
    isDefault?: unknown;
  }
) => {
  const accountNumber = String(payload.accountNumber ?? "").trim();
  const ifscCode = String(payload.ifscCode ?? "")
    .trim()
    .toUpperCase();
  const bankName = String(payload.bankName ?? "").trim();
  const accountHolderName = String(payload.accountHolderName ?? "").trim();
  const branchName = String(payload.branchName ?? "").trim();

  if (
    !accountNumber ||
    !ifscCode ||
    !bankName ||
    !accountHolderName ||
    !branchName
  ) {
    throw new AppError(
      "Please provide all required bank details (accountNumber, ifscCode, bankName, accountHolderName, branchName)",
      400
    );
  }

  const res = await prisma.$transaction(async (tx) => {
    const activeCount = await tx.vendorBankAccount.count({
      where: { vendorId, isActive: true },
    });
    const shouldBeDefault =
      payload.isDefault === true ||
      payload.isDefault === "true" ||
      activeCount === 0;

    if (shouldBeDefault) {
      await tx.vendorBankAccount.updateMany({
        where: { vendorId },
        data: { isDefault: false },
      });
    }

    const created = await tx.vendorBankAccount.create({
      data: {
        vendorId,
        accountNumber,
        ifscCode,
        bankName,
        accountHolderName,
        branchName,
        isDefault: shouldBeDefault,
        isActive: true,
      },
    });

    const bankAccounts = await tx.vendorBankAccount.findMany({
      where: { vendorId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { bankAccount: created, bankAccounts };
  });

  notifyVendorPaymentMethodUpdated({
    vendorId,
    body: `New bank account ${res.bankAccount.bankName} (****${res.bankAccount.accountNumber.slice(-4)}) has been added${res.bankAccount.isDefault ? " as your default payout bank" : ""}.`,
    screen: "/Screens/vendor/bank-accounts",
    data: { bankAccountId: res.bankAccount.id },
  });

  return res;
};

export const updateVendorBankAccount = async (
  vendorId: string,
  bankAccountId: string,
  payload: {
    accountNumber?: unknown;
    ifscCode?: unknown;
    bankName?: unknown;
    accountHolderName?: unknown;
    branchName?: unknown;
    isDefault?: unknown;
  }
) => {
  const res = await prisma.$transaction(async (tx) => {
    const existing = await tx.vendorBankAccount.findFirst({
      where: { id: bankAccountId, vendorId, isActive: true },
    });
    if (!existing) {
      throw new AppError("Bank account not found", 404);
    }

    const wantsDefault =
      payload.isDefault === true || payload.isDefault === "true";
    if (wantsDefault) {
      await tx.vendorBankAccount.updateMany({
        where: { vendorId },
        data: { isDefault: false },
      });
    }

    const updated = await tx.vendorBankAccount.update({
      where: { id: bankAccountId },
      data: {
        ...(payload.accountNumber !== undefined
          ? { accountNumber: String(payload.accountNumber).trim() }
          : {}),
        ...(payload.ifscCode !== undefined
          ? { ifscCode: String(payload.ifscCode).trim().toUpperCase() }
          : {}),
        ...(payload.bankName !== undefined
          ? { bankName: String(payload.bankName).trim() }
          : {}),
        ...(payload.accountHolderName !== undefined
          ? { accountHolderName: String(payload.accountHolderName).trim() }
          : {}),
        ...(payload.branchName !== undefined
          ? { branchName: String(payload.branchName).trim() }
          : {}),
        ...(wantsDefault ? { isDefault: true } : {}),
      },
    });

    const bankAccounts = await tx.vendorBankAccount.findMany({
      where: { vendorId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { bankAccount: updated, bankAccounts };
  });

  notifyVendorPaymentMethodUpdated({
    vendorId,
    body: `Your bank account ${res.bankAccount.bankName} (****${res.bankAccount.accountNumber.slice(-4)}) has been updated.`,
    screen: "/Screens/vendor/bank-accounts",
    data: { bankAccountId: res.bankAccount.id },
  });

  return res;
};

export const deleteVendorBankAccount = async (
  vendorId: string,
  bankAccountId: string
) => {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.vendorBankAccount.findFirst({
      where: { id: bankAccountId, vendorId, isActive: true },
    });
    if (!existing) {
      throw new AppError("Bank account not found", 404);
    }

    await tx.vendorBankAccount.delete({ where: { id: bankAccountId } });

    const remaining = await tx.vendorBankAccount.findMany({
      where: { vendorId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });

    if (existing.isDefault && remaining.length > 0) {
      await tx.vendorBankAccount.update({
        where: { id: remaining[0].id },
        data: { isDefault: true },
      });
      remaining[0].isDefault = true;
    }

    return { bankAccounts: remaining };
  });
};

export const setDefaultVendorBankAccount = async (
  vendorId: string,
  bankAccountId: string
) => {
  const res = await prisma.$transaction(async (tx) => {
    const existing = await tx.vendorBankAccount.findFirst({
      where: { id: bankAccountId, vendorId, isActive: true },
    });
    if (!existing) {
      throw new AppError("Bank account not found", 404);
    }

    await tx.vendorBankAccount.updateMany({
      where: { vendorId },
      data: { isDefault: false },
    });

    const updated = await tx.vendorBankAccount.update({
      where: { id: bankAccountId },
      data: { isDefault: true },
    });

    const bankAccounts = await tx.vendorBankAccount.findMany({
      where: { vendorId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { bankAccount: updated, bankAccounts };
  });

  notifyVendorPaymentMethodUpdated({
    vendorId,
    body: `Your default payout bank account is now ${res.bankAccount.bankName} (****${res.bankAccount.accountNumber.slice(-4)}).`,
    screen: "/Screens/vendor/bank-accounts",
    data: { bankAccountId: res.bankAccount.id, isDefault: true },
  });

  return res;
};

// =============================================================================
// WALLETS / UPI CRUD
// =============================================================================

export const getVendorWallets = async (vendorId: string) => {
  return prisma.vendorPaymentWallet.findMany({
    where: { vendorId, isActive: true },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
};

export const addVendorWallet = async (
  vendorId: string,
  payload: {
    walletName?: unknown;
    walletId?: unknown;
    qrCode?: unknown;
    isDefault?: unknown;
  },
  file?: { buffer: Buffer; mimetype?: string } | null
) => {
  const walletName = String(payload.walletName ?? "").trim();
  const walletIdVal = String(payload.walletId ?? "").trim();

  if (!walletName || !walletIdVal) {
    throw new AppError("Please provide walletName and walletId", 400);
  }

  let qrCodeUrl = payload.qrCode ? String(payload.qrCode).trim() : null;
  let uploadedPublicId: string | null = null;
  if (file?.buffer) {
    const uploaded = await uploadAssetToCloudinary(
      file.buffer,
      "moffin_vendors/wallet_qr",
      file.mimetype
    );
    qrCodeUrl = uploaded.secure_url;
    uploadedPublicId = uploaded.public_id;
  }

  try {
    const res = await prisma.$transaction(async (tx) => {
      const activeCount = await tx.vendorPaymentWallet.count({
        where: { vendorId, isActive: true },
      });
      const shouldBeDefault =
        payload.isDefault === true ||
        payload.isDefault === "true" ||
        activeCount === 0;

      if (shouldBeDefault) {
        await tx.vendorPaymentWallet.updateMany({
          where: { vendorId },
          data: { isDefault: false },
        });
      }

      const created = await tx.vendorPaymentWallet.create({
        data: {
          vendorId,
          walletName,
          walletId: walletIdVal,
          qrCode: qrCodeUrl,
          isDefault: shouldBeDefault,
          isActive: true,
        },
      });

      const wallets = await tx.vendorPaymentWallet.findMany({
        where: { vendorId, isActive: true },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      });

      return { wallet: created, wallets };
    });

    notifyVendorPaymentMethodUpdated({
      vendorId,
      body: `New wallet/UPI ${res.wallet.walletName} (${res.wallet.walletId}) has been added${res.wallet.isDefault ? " as your default wallet" : ""}.`,
      screen: "/Screens/vendor/wallets",
      data: { walletId: res.wallet.id },
    });

    return res;
  } catch (err) {
    if (uploadedPublicId) {
      await destroyCloudinaryAsset(uploadedPublicId);
    }
    throw err;
  }
};

export const updateVendorWallet = async (
  vendorId: string,
  walletSubId: string,
  payload: {
    walletName?: unknown;
    walletId?: unknown;
    qrCode?: unknown;
    isDefault?: unknown;
  },
  file?: { buffer: Buffer; mimetype?: string } | null
) => {
  const existing = await prisma.vendorPaymentWallet.findFirst({
    where: { id: walletSubId, vendorId, isActive: true },
  });
  if (!existing) {
    throw new AppError("Wallet not found", 404);
  }

  let nextQrCode: string | null | undefined =
    payload.qrCode !== undefined
      ? String(payload.qrCode ?? "").trim() || null
      : undefined;
  let uploadedPublicId: string | null = null;
  if (file?.buffer) {
    const uploaded = await uploadAssetToCloudinary(
      file.buffer,
      "moffin_vendors/wallet_qr",
      file.mimetype
    );
    nextQrCode = uploaded.secure_url;
    uploadedPublicId = uploaded.public_id;
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const wantsDefault =
        payload.isDefault === true || payload.isDefault === "true";
      if (wantsDefault) {
        await tx.vendorPaymentWallet.updateMany({
          where: { vendorId },
          data: { isDefault: false },
        });
      }

      const updated = await tx.vendorPaymentWallet.update({
        where: { id: walletSubId },
        data: {
          ...(payload.walletName !== undefined
            ? { walletName: String(payload.walletName).trim() }
            : {}),
          ...(payload.walletId !== undefined
            ? { walletId: String(payload.walletId).trim() }
            : {}),
          ...(nextQrCode !== undefined ? { qrCode: nextQrCode } : {}),
          ...(wantsDefault ? { isDefault: true } : {}),
        },
      });

      const wallets = await tx.vendorPaymentWallet.findMany({
        where: { vendorId, isActive: true },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      });

      return { wallet: updated, wallets };
    });

    if (
      uploadedPublicId &&
      existing.qrCode &&
      existing.qrCode !== nextQrCode
    ) {
      const oldId = extractCloudinaryPublicId(existing.qrCode);
      if (oldId) await destroyCloudinaryAsset(oldId);
    }

    notifyVendorPaymentMethodUpdated({
      vendorId,
      body: `Your wallet/UPI ${result.wallet.walletName} (${result.wallet.walletId}) has been updated.`,
      screen: "/Screens/vendor/wallets",
      data: { walletId: result.wallet.id },
    });

    return result;
  } catch (err) {
    if (uploadedPublicId) {
      await destroyCloudinaryAsset(uploadedPublicId);
    }
    throw err;
  }
};

export const deleteVendorWallet = async (
  vendorId: string,
  walletSubId: string
) => {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.vendorPaymentWallet.findFirst({
      where: { id: walletSubId, vendorId, isActive: true },
    });
    if (!existing) {
      throw new AppError("Wallet not found", 404);
    }

    await tx.vendorPaymentWallet.delete({ where: { id: walletSubId } });

    const remaining = await tx.vendorPaymentWallet.findMany({
      where: { vendorId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });

    if (existing.isDefault && remaining.length > 0) {
      await tx.vendorPaymentWallet.update({
        where: { id: remaining[0].id },
        data: { isDefault: true },
      });
      remaining[0].isDefault = true;
    }

    if (existing.qrCode) {
      const oldId = extractCloudinaryPublicId(existing.qrCode);
      if (oldId) await destroyCloudinaryAsset(oldId);
    }

    return { wallets: remaining };
  });
};

export const setDefaultVendorWallet = async (
  vendorId: string,
  walletSubId: string
) => {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.vendorPaymentWallet.findFirst({
      where: { id: walletSubId, vendorId, isActive: true },
    });
    if (!existing) {
      throw new AppError("Wallet not found", 404);
    }

    await tx.vendorPaymentWallet.updateMany({
      where: { vendorId },
      data: { isDefault: false },
    });

    const updated = await tx.vendorPaymentWallet.update({
      where: { id: walletSubId },
      data: { isDefault: true },
    });

    const wallets = await tx.vendorPaymentWallet.findMany({
      where: { vendorId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { wallet: updated, wallets };
  });

  notifyVendorPaymentMethodUpdated({
    vendorId,
    body: `Your default wallet/UPI has been set to ${result.wallet.walletName} (${result.wallet.walletId}).`,
    screen: "/Screens/vendor/wallets",
    data: { walletId: result.wallet.id, isDefault: true },
  });

  return result;
};

// =============================================================================
// VENDOR DOCUMENTS CRUD
// =============================================================================

export const getVendorDocuments = async (vendorId: string) => {
  return prisma.vendorDocument.findMany({
    where: { vendorId },
    orderBy: { createdAt: "desc" },
  });
};

export const uploadVendorDocument = async (
  vendorId: string,
  payload: {
    documentType?: unknown;
    title?: unknown;
    notes?: unknown;
    fileUrl?: unknown;
  },
  file?: { buffer: Buffer; mimetype?: string } | null
) => {
  const documentType = String(payload.documentType ?? "identity").trim();
  const title = String(payload.title ?? documentType).trim();
  const notes = payload.notes ? String(payload.notes).trim() : null;

  let fileUrl = payload.fileUrl ? String(payload.fileUrl).trim() : "";
  let publicId: string | null = null;

  if (file?.buffer) {
    const uploaded = await uploadAssetToCloudinary(
      file.buffer,
      "moffin_vendors/documents",
      file.mimetype
    );
    fileUrl = uploaded.secure_url;
    publicId = uploaded.public_id;
  }

  if (!fileUrl) {
    throw new AppError(
      "Document file (image/PDF) or fileUrl is required",
      400
    );
  }

  try {
    const document = await prisma.$transaction(async (tx) => {
      const created = await tx.vendorDocument.create({
        data: {
          vendorId,
          documentType,
          title,
          fileUrl,
          publicId,
          notes,
          status: "pending",
        },
      });

      const vendor = await tx.vendor.findUnique({
        where: { id: vendorId },
        select: { document: true },
      });
      if (vendor && !vendor.document) {
        await tx.vendor.update({
          where: { id: vendorId },
          data: { document: fileUrl },
        });
      }

      return created;
    });

    await logAction({
      actor: vendorId,
      actorRole: "vendor",
      action: "VENDOR_DOCUMENT_UPLOADED",
      targetType: "VendorDocument",
      targetId: document.id,
      metadata: { documentType, title },
    });
    await recordVendorActivity({
      vendorId,
      actorId: vendorId,
      actorRole: "vendor",
      eventType: "DOCUMENT_UPLOADED",
      summary: `Uploaded KYC document "${title}" (${documentType})`,
      entityType: "VendorDocument",
      entityId: document.id,
      attachmentUrl: document.fileUrl,
      newValue: { documentType, title, status: document.status },
    });

    return document;
  } catch (err) {
    if (publicId) {
      await destroyCloudinaryAsset(publicId);
    }
    throw err;
  }
};

export const deleteVendorDocument = async (
  vendorId: string,
  documentId: string
) => {
  const existing = await prisma.vendorDocument.findFirst({
    where: { id: documentId, vendorId },
  });
  if (!existing) {
    throw new AppError("Vendor document not found", 404);
  }

  await prisma.vendorDocument.delete({ where: { id: documentId } });

  const oldPublicId =
    existing.publicId || extractCloudinaryPublicId(existing.fileUrl);
  if (oldPublicId) {
    await destroyCloudinaryAsset(oldPublicId);
  }

  return { deletedId: documentId };
};

// =============================================================================
// ADMIN VENDOR MANAGEMENT & APPROVALS
// =============================================================================

export const getPendingVendorsAdmin = async (
  query: { page?: unknown; limit?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    10,
    100
  );
  const where: Prisma.VendorWhereInput = { verificationStatus: "pending" };

  const [vendors, total] = await Promise.all([
    prisma.vendor.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        financialWallet: {
          select: {
            balance: true,
            lockedBalance: true,
            commissionBalance: true,
            totalDeposited: true,
            totalCommissionEarned: true,
            totalWithdrawn: true,
          },
        },
      },
    }),
    prisma.vendor.count({ where }),
  ]);

  return {
    vendors: vendors.map((v) => sanitizeVendorRecord(v)),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getAllVendorsAdmin = async (
  query: {
    page?: unknown;
    limit?: unknown;
    verificationStatus?: unknown;
    isActive?: unknown;
    search?: unknown;
  } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    10,
    100
  );

  const where: Prisma.VendorWhereInput = {};
  if (
    typeof query.verificationStatus === "string" &&
    ["pending", "approved", "rejected"].includes(query.verificationStatus)
  ) {
    where.verificationStatus =
      query.verificationStatus as VendorVerificationStatus;
  }

  if (query.isActive !== undefined && query.isActive !== "") {
    where.isActive = query.isActive === "true" || query.isActive === true;
  }

  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    where.OR = [
      { firstName: { contains: search, mode: "insensitive" } },
      { lastName: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { mobileNumber: { contains: search, mode: "insensitive" } },
    ];
  }

  const [vendors, total] = await Promise.all([
    prisma.vendor.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        financialWallet: {
          select: {
            balance: true,
            lockedBalance: true,
            commissionBalance: true,
            totalDeposited: true,
            totalCommissionEarned: true,
            totalWithdrawn: true,
          },
        },
      },
    }),
    prisma.vendor.count({ where }),
  ]);

  const { year, month } = getKolkataDate();
  const vendorIds = vendors.map((v) => v.id);
  const monthlyTiers =
    vendorIds.length > 0
      ? await prisma.vendorMonthlyTier.findMany({
          where: { vendorId: { in: vendorIds }, year, month },
        })
      : [];
  const monthlyMap = new Map(monthlyTiers.map((m) => [m.vendorId, m]));

  const enrichedVendors = vendors.map((v) => {
    const safe = sanitizeVendorRecord(v);
    const m = monthlyMap.get(v.id);
    if (m) {
      return {
        ...safe,
        currentTierName: m.currentTierDisplayName || m.currentTierName,
        currentTierDisplayName: m.currentTierDisplayName || m.currentTierName,
        commissionMode: m.commissionMode,
        manualCommissionRate: m.manualCommissionRate,
        manualCommissionReason: m.manualCommissionReason,
        effectiveCommissionRate: m.effectiveCommissionRate,
        totalMonthlyTopUp: m.totalTopUp,
      };
    }
    return {
      ...safe,
      totalMonthlyTopUp: 0,
    };
  });

  return {
    vendors: enrichedVendors,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getVendorByIdAdmin = async (vendorId: string) => {
  return getVendorProfileWithRelations(vendorId);
};

export const approveVendorAdmin = async (vendorId: string, adminId: string) => {
  const existing = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!existing) {
    throw new AppError("Vendor not found", 404);
  }

  const updated = await prisma.vendor.update({
    where: { id: vendorId },
    data: {
      verificationStatus: "approved",
      rejectionReason: null,
    },
  });

  await Promise.all([
    getOrCreateVendorWallet(vendorId),
    syncVendorToQueue(vendorId),
    logAction({
      actor: adminId,
      actorRole: "super_admin",
      action: "VENDOR_APPROVED",
      targetType: "Vendor",
      targetId: vendorId,
      metadata: { email: updated.email },
    }),
    recordVendorActivity({
      vendorId,
      actorId: adminId,
      actorRole: "super_admin",
      eventType: "VENDOR_KYC_APPROVED",
      summary: `Vendor KYC approved by SuperAdmin`,
      entityType: "Vendor",
      entityId: vendorId,
      previousValue: { verificationStatus: existing.verificationStatus },
      newValue: { verificationStatus: "approved" },
    }),
  ]);

  const sanitized = sanitizeVendorRecord(updated);
  emitRealtimeEvent({
    event: "vendor:updated",
    vendorId,
    payload: {
      action: "approved",
      verificationStatus: updated.verificationStatus,
    },
  });
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: vendorId,
    category: "kyc",
    type: "vendor_kyc_approved",
    title: "Account Approved by Admin",
    body: "Your Mofinn vendor KYC verification has been approved. Your wallet & FCFS allocation queue are now active!",
    screen: "/(vendor)/profile",
    channelId: "account_kyc",
    priority: "high",
    data: {
      verificationStatus: updated.verificationStatus,
    },
  });
  return sanitized;
};

export const rejectVendorAdmin = async (
  vendorId: string,
  rejectionReason: string,
  adminId: string
) => {
  const cleanReason = rejectionReason?.trim();
  if (!cleanReason) {
    throw new AppError("Please provide a valid rejectionReason", 400);
  }

  const existing = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!existing) {
    throw new AppError("Vendor not found", 404);
  }

  const updated = await prisma.vendor.update({
    where: { id: vendorId },
    data: {
      verificationStatus: "rejected",
      rejectionReason: cleanReason,
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "VENDOR_REJECTED",
    targetType: "Vendor",
    targetId: vendorId,
    metadata: { rejectionReason: cleanReason },
  });
  await recordVendorActivity({
    vendorId,
    actorId: adminId,
    actorRole: "super_admin",
    eventType: "VENDOR_KYC_REJECTED",
    summary: `Vendor KYC rejected: ${cleanReason}`,
    entityType: "Vendor",
    entityId: vendorId,
    previousValue: { verificationStatus: existing.verificationStatus },
    newValue: { verificationStatus: "rejected", rejectionReason: cleanReason },
  });

  const sanitized = sanitizeVendorRecord(updated);
  emitRealtimeEvent({
    event: "vendor:updated",
    vendorId,
    payload: {
      action: "rejected",
      verificationStatus: updated.verificationStatus,
    },
  });
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: vendorId,
    category: "admin_response",
    type: "vendor_kyc_rejected",
    title: "KYC Verification Update",
    body: `Admin reviewed your account: Rejected (${cleanReason}). Review documents and update your details.`,
    screen: "/Screens/vendor/documents",
    channelId: "admin_updates",
    priority: "high",
    data: {
      verificationStatus: updated.verificationStatus,
      rejectionReason: cleanReason,
    },
  });
  return sanitized;
};

export const setVendorActiveStatusAdmin = async (
  vendorId: string,
  isActive: boolean,
  adminId: string
) => {
  const existing = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!existing) {
    throw new AppError("Vendor not found", 404);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const v = await tx.vendor.update({
      where: { id: vendorId },
      data: { isActive },
    });
    await tx.fcfsQueue.updateMany({
      where: { vendorId },
      data: { isActive },
    });
    return v;
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: isActive ? "VENDOR_ACTIVATED" : "VENDOR_DEACTIVATED",
    targetType: "Vendor",
    targetId: vendorId,
    metadata: { isActive },
  });
  await recordVendorActivity({
    vendorId,
    actorId: adminId,
    actorRole: "super_admin",
    eventType: isActive ? "VENDOR_ACTIVATED" : "VENDOR_SUSPENDED",
    summary: isActive
      ? `Vendor account activated by Admin`
      : `Vendor account suspended/deactivated by Admin`,
    entityType: "Vendor",
    entityId: vendorId,
    newValue: { isActive },
  });

  const sanitized = sanitizeVendorRecord(updated);
  emitRealtimeEvent({
    event: "vendor:updated",
    vendorId,
    payload: {
      action: "active_toggled",
      isActive,
    },
  });
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: vendorId,
    category: "account",
    type: isActive ? "vendor_account_activated" : "vendor_account_suspended",
    title: isActive ? "Account Activated" : "Account Suspended",
    body: isActive
      ? "Your Mofinn vendor account has been activated by an administrator."
      : "Your Mofinn vendor account has been suspended by an administrator. Contact support for assistance.",
    screen: "/(vendor)/profile",
    channelId: "account_kyc",
    priority: "high",
    data: { isActive },
  });
  return sanitized;
};

export const setVendorWithdrawalEligibilityAdmin = async (
  vendorId: string,
  isWithdrawalEligible: boolean,
  reason: string,
  adminId: string
) => {
  const existing = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!existing) {
    throw new AppError("Vendor not found", 404);
  }

  const cleanReason =
    String(reason ?? "").trim() ||
    (isWithdrawalEligible
      ? "Withdrawal eligibility enabled by Super Admin"
      : "Withdrawal eligibility disabled by Super Admin");

  const updated = await prisma.vendor.update({
    where: { id: vendorId },
    data: {
      isWithdrawalEligible,
      withdrawalUnlockedAt: isWithdrawalEligible
        ? existing.withdrawalUnlockedAt ?? new Date()
        : null,
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: isWithdrawalEligible
      ? "ADMIN_VENDOR_WITHDRAWAL_ELIGIBILITY_ENABLED"
      : "ADMIN_VENDOR_WITHDRAWAL_ELIGIBILITY_DISABLED",
    targetType: "Vendor",
    targetId: vendorId,
    metadata: { isWithdrawalEligible, reason: cleanReason },
  });

  const sanitized = sanitizeVendorRecord(updated);
  emitRealtimeEvent({
    event: "vendor:updated",
    vendorId,
    payload: {
      action: "withdrawal_eligibility_updated",
      isWithdrawalEligible,
    },
  });
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: vendorId,
    category: "withdrawal",
    type: isWithdrawalEligible
      ? "withdrawal_eligibility_enabled"
      : "withdrawal_eligibility_disabled",
    title: isWithdrawalEligible
      ? "Withdrawal Eligibility Enabled"
      : "Withdrawal Eligibility Disabled",
    body: isWithdrawalEligible
      ? `Super Admin enabled commission withdrawals for your account. (${cleanReason})`
      : `Super Admin temporarily disabled commission withdrawals for your account. Reason: ${cleanReason}.`,
    screen: "/Screens/vendor/withdrawals",
    channelId: "withdrawals",
    priority: "high",
    data: { isWithdrawalEligible, reason: cleanReason },
  });

  return sanitized;
};

export const reviewVendorDocumentAdmin = async (
  vendorId: string,
  documentId: string,
  payload: { status?: unknown; notes?: unknown },
  adminId: string
) => {
  const rawStatus = String(payload.status ?? "").toLowerCase();
  if (rawStatus !== "approved" && rawStatus !== "rejected" && rawStatus !== "pending") {
    throw new AppError(
      "status must be 'approved', 'rejected', or 'pending'",
      400
    );
  }

  const doc = await prisma.vendorDocument.findFirst({
    where: { id: documentId, vendorId },
  });
  if (!doc) {
    throw new AppError("Vendor document not found", 404);
  }

  const updated = await prisma.vendorDocument.update({
    where: { id: documentId },
    data: {
      status: rawStatus as VendorDocumentStatus,
      notes:
        payload.notes !== undefined
          ? String(payload.notes ?? "").trim() || null
          : doc.notes,
      reviewedAt: new Date(),
      reviewedBy: adminId,
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "VENDOR_DOCUMENT_REVIEWED",
    targetType: "VendorDocument",
    targetId: documentId,
    metadata: { vendorId, status: rawStatus },
  });
  await recordVendorActivity({
    vendorId,
    actorId: adminId,
    actorRole: "super_admin",
    eventType: "DOCUMENT_REVIEWED",
    summary: `Document "${updated.title}" marked ${rawStatus.toUpperCase()}${updated.notes ? ` (${updated.notes})` : ""}`,
    entityType: "VendorDocument",
    entityId: documentId,
    attachmentUrl: updated.fileUrl,
    previousValue: { status: doc.status },
    newValue: { status: rawStatus, notes: updated.notes },
  });

  emitRealtimeEvent({
    event: "vendor:updated",
    vendorId,
    payload: {
      action: "document_reviewed",
      documentId,
      status: rawStatus,
    },
  });
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: vendorId,
    category: "kyc",
    type: "document_reviewed",
    title: `Document ${rawStatus === "approved" ? "Approved" : rawStatus === "rejected" ? "Rejected" : "Updated"}`,
    body: `Admin reviewed your document "${updated.title}": Status is now ${rawStatus.toUpperCase()}${updated.notes ? ` — ${updated.notes}` : ""}.`,
    screen: "/Screens/vendor/documents",
    channelId: "account_kyc",
    priority: "high",
    data: {
      documentId,
      title: updated.title,
      status: rawStatus,
      notes: updated.notes,
    },
  });

  return updated;
};

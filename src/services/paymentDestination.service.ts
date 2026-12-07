import type { DestinationType, PaymentDestination, Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { uploadAssetToCloudinary } from "../utils/cloudinaryUpload.js";
import {
  findCountryByDialCode,
  findCountryByIso,
  normalizeDialCode,
  resolveVendorCountry,
} from "../utils/countryCodes.js";
import { buildPaymentDestinationSeedDocs } from "../utils/countryPaymentCatalog.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";

export type FormattedDestination = PaymentDestination & {
  destinationType: DestinationType;
};

const formatDestination = (dest: PaymentDestination): FormattedDestination => ({
  ...dest,
  destinationType: dest.type,
});

const resolveDestinationCountryFields = (input: {
  countryIso?: string | null;
  countryCode?: string | null;
  countryName?: string | null;
  dialCodeDisplay?: string | null;
}) => {
  const matched =
    (input.countryIso && findCountryByIso(input.countryIso)) ||
    (input.countryCode && findCountryByDialCode(input.countryCode)) ||
    null;

  return {
    countryIso:
      matched?.iso2 ||
      (input.countryIso ? input.countryIso.trim().toUpperCase() : null),
    countryCode:
      matched?.dialCode ||
      (input.countryCode ? normalizeDialCode(input.countryCode) : null),
    countryName: matched?.name || input.countryName?.trim() || null,
    dialCodeDisplay:
      input.dialCodeDisplay?.trim() || matched?.dialCode || null,
  };
};

export interface CreateDestinationInput {
  type?: DestinationType | string;
  destinationType?: DestinationType | string;
  name?: string;
  bankName?: string;
  accountNumber?: string;
  branchName?: string;
  ifscCode?: string;
  accountHolderName?: string;
  walletName?: string;
  walletId?: string;
  qrCode?: string;
  minAmount?: number;
  maxAmount?: number;
  dailyLimit?: number;
  instructions?: string;
  countryName?: string;
  countryIso?: string;
  countryCode?: string;
  dialCodeDisplay?: string;
  sourceTag?: string;
  isActive?: boolean | string;
}

export const createDestination = async (
  input: CreateDestinationInput,
  qrFile?: { buffer: Buffer; mimetype?: string } | null,
  adminId?: string
): Promise<FormattedDestination> => {
  const rawType = (input.type || input.destinationType || "").toLowerCase();
  if (rawType !== "bank" && rawType !== "wallet") {
    throw new AppError("Destination type must be 'bank' or 'wallet'", 400);
  }
  const destType: DestinationType = rawType;

  let qrCodeUrl = input.qrCode?.trim() || null;
  if (qrFile?.buffer) {
    const uploaded = await uploadAssetToCloudinary(
      qrFile.buffer,
      "moffin_admin/destinations_qr",
      qrFile.mimetype
    );
    qrCodeUrl = uploaded.secure_url;
  }

  const name =
    input.name?.trim() ||
    input.bankName?.trim() ||
    input.walletName?.trim() ||
    (destType === "bank" ? "Company Bank Account" : "Company UPI Wallet");

  const countryMeta = resolveDestinationCountryFields(input);

  const created = await prisma.paymentDestination.create({
    data: {
      type: destType,
      name,
      bankName: input.bankName?.trim() || null,
      accountNumber: input.accountNumber?.trim() || null,
      branchName: input.branchName?.trim() || null,
      ifscCode: input.ifscCode?.trim().toUpperCase() || null,
      accountHolderName: input.accountHolderName?.trim() || null,
      walletName: input.walletName?.trim() || null,
      walletId: input.walletId?.trim() || null,
      qrCode: qrCodeUrl,
      minAmount: Number(input.minAmount ?? 100) || 100,
      maxAmount: Number(input.maxAmount ?? 5000000) || 5000000,
      dailyLimit: Number(input.dailyLimit ?? 10000000) || 10000000,
      instructions: input.instructions?.trim() || null,
      ...countryMeta,
      sourceTag: input.sourceTag?.trim() || "manual",
      isActive:
        input.isActive !== undefined
          ? input.isActive !== false && input.isActive !== "false"
          : true,
      createdBy: adminId || null,
      updatedBy: adminId || null,
    },
  });

  await logAction({
    actor: adminId || "system",
    actorRole: adminId ? "super_admin" : "system",
    action: "PAYMENT_DESTINATION_CREATED",
    targetType: "PaymentDestination",
    targetId: created.id,
    metadata: { name: created.name, type: created.type, countryIso: created.countryIso },
  });

  const formatted = formatDestination(created);
  emitRealtimeEvent({
    event: "destination:updated",
    includeAllVendors: true,
    payload: {
      action: "created",
      destinationId: created.id,
      countryIso: created.countryIso,
    },
  });
  return formatted;
};

export const getDestinationsForVendor = async (
  vendor: {
    countryIso?: string | null;
    countryCode?: string | null;
    mobileNumber?: string | null;
  },
  query: {
    type?: unknown;
    method?: unknown;
    countryIso?: unknown;
    countryCode?: unknown;
    includeAllCountries?: unknown;
    search?: unknown;
    page?: unknown;
    limit?: unknown;
  } = {}
) => {
  const resolvedCountry =
    (typeof query.countryIso === "string" && findCountryByIso(query.countryIso)) ||
    (typeof query.countryCode === "string" &&
      findCountryByDialCode(query.countryCode)) ||
    resolveVendorCountry(vendor);

  const includeAll =
    query.includeAllCountries === true || query.includeAllCountries === "true";

  const where: Prisma.PaymentDestinationWhereInput = {
    isActive: true,
  };

  const methodOrType = String(query.type || query.method || "")
    .trim()
    .toLowerCase();
  if (methodOrType === "bank" || methodOrType === "wallet") {
    where.type = methodOrType;
  }

  const andClauses: Prisma.PaymentDestinationWhereInput[] = [];
  if (!includeAll) {
    andClauses.push({
      OR: [
        { countryIso: resolvedCountry.iso2 },
        { countryIso: null, countryCode: resolvedCountry.dialCode },
      ],
    });
  }

  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    andClauses.push({
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { bankName: { contains: search, mode: "insensitive" } },
        { walletName: { contains: search, mode: "insensitive" } },
        { countryName: { contains: search, mode: "insensitive" } },
        { countryIso: { contains: search, mode: "insensitive" } },
        { countryCode: { contains: search, mode: "insensitive" } },
        { accountNumber: { contains: search, mode: "insensitive" } },
        { walletId: { contains: search, mode: "insensitive" } },
      ],
    });
  }

  if (andClauses.length > 0) {
    where.AND = andClauses;
  }

  const shouldPaginate =
    includeAll || query.page !== undefined || query.limit !== undefined;

  if (shouldPaginate) {
    const { page, limit, skip } = parsePaginationParams(
      query.page,
      query.limit,
      15,
      100
    );

    const [rows, total] = await Promise.all([
      prisma.paymentDestination.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { name: "asc" }, { id: "asc" }],
        skip,
        take: limit,
      }),
      prisma.paymentDestination.count({ where }),
    ]);

    const destinations = rows.map(formatDestination);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return {
      vendorCountry: resolvedCountry,
      destinations,
      banks: destinations.filter((d) => d.type === "bank"),
      wallets: destinations.filter((d) => d.type === "wallet"),
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasMore: page < totalPages,
      },
    };
  }

  const rows = await prisma.paymentDestination.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { name: "asc" }, { id: "asc" }],
  });

  const destinations = rows.map(formatDestination);
  return {
    vendorCountry: resolvedCountry,
    destinations,
    banks: destinations.filter((d) => d.type === "bank"),
    wallets: destinations.filter((d) => d.type === "wallet"),
    pagination: {
      total: destinations.length,
      page: 1,
      limit: Math.max(15, destinations.length),
      totalPages: 1,
      hasMore: false,
    },
  };
};

export const getDestinationsForAdmin = async (
  query: {
    isActive?: unknown;
    type?: unknown;
    countryIso?: unknown;
    countryCode?: unknown;
    search?: unknown;
    page?: unknown;
    limit?: unknown;
  } = {}
) => {
  const where: Prisma.PaymentDestinationWhereInput = {};

  if (query.isActive === true || query.isActive === "true") {
    where.isActive = true;
  } else if (query.isActive === false || query.isActive === "false") {
    where.isActive = false;
  }

  const rawType = typeof query.type === "string" ? query.type.trim().toLowerCase() : "";
  if (rawType && rawType !== "all" && (rawType === "bank" || rawType === "wallet")) {
    where.type = rawType;
  }

  if (typeof query.countryIso === "string" && query.countryIso.trim()) {
    where.countryIso = query.countryIso.trim().toUpperCase();
  }
  if (typeof query.countryCode === "string" && query.countryCode.trim()) {
    where.countryCode = normalizeDialCode(query.countryCode) || undefined;
  }

  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { bankName: { contains: search, mode: "insensitive" } },
      { walletName: { contains: search, mode: "insensitive" } },
      { countryName: { contains: search, mode: "insensitive" } },
      { countryIso: { contains: search, mode: "insensitive" } },
      { accountNumber: { contains: search, mode: "insensitive" } },
      { walletId: { contains: search, mode: "insensitive" } },
    ];
  }

  if (query.page !== undefined || query.limit !== undefined) {
    const { page, limit, skip } = parsePaginationParams(
      query.page,
      query.limit,
      25,
      200
    );

    const [rows, total, banks, wallets, distinctCountries] = await Promise.all([
      prisma.paymentDestination.findMany({
        where,
        orderBy: [{ countryName: "asc" }, { name: "asc" }],
        skip,
        take: limit,
      }),
      prisma.paymentDestination.count({ where }),
      prisma.paymentDestination.count({ where: { ...where, type: "bank" } }),
      prisma.paymentDestination.count({ where: { ...where, type: "wallet" } }),
      prisma.paymentDestination.findMany({
        where,
        distinct: ["countryIso"],
        select: { countryIso: true },
      }),
    ]);

    return {
      destinations: rows.map(formatDestination),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      stats: {
        total,
        banks,
        wallets,
        countries: distinctCountries.filter((c) => Boolean(c.countryIso)).length,
      },
    };
  }

  const rows = await prisma.paymentDestination.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
  });
  return {
    destinations: rows.map(formatDestination),
  };
};

export const getDestinationById = async (
  id: string
): Promise<FormattedDestination> => {
  const dest = await prisma.paymentDestination.findUnique({ where: { id } });
  if (!dest) {
    throw new AppError("Payment destination not found", 404);
  }
  return formatDestination(dest);
};

export const updateDestination = async (
  id: string,
  input: CreateDestinationInput,
  qrFile?: { buffer: Buffer; mimetype?: string } | null,
  adminId?: string
): Promise<FormattedDestination> => {
  const existing = await prisma.paymentDestination.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Payment destination not found", 404);
  }

  let qrCodeUrl = existing.qrCode;
  if (qrFile?.buffer) {
    const uploaded = await uploadAssetToCloudinary(
      qrFile.buffer,
      "moffin_admin/destinations_qr",
      qrFile.mimetype
    );
    qrCodeUrl = uploaded.secure_url;
  } else if (input.qrCode !== undefined) {
    qrCodeUrl = input.qrCode?.trim() || null;
  }

  const rawType = (input.type || input.destinationType || existing.type).toLowerCase();
  const nextType: DestinationType =
    rawType === "bank" || rawType === "wallet" ? rawType : existing.type;

  const countryMeta =
    input.countryIso !== undefined ||
    input.countryCode !== undefined ||
    input.countryName !== undefined
      ? resolveDestinationCountryFields(input)
      : {};

  const updated = await prisma.paymentDestination.update({
    where: { id },
    data: {
      type: nextType,
      name: input.name?.trim() || existing.name,
      bankName:
        input.bankName !== undefined
          ? input.bankName?.trim() || null
          : existing.bankName,
      accountNumber:
        input.accountNumber !== undefined
          ? input.accountNumber?.trim() || null
          : existing.accountNumber,
      branchName:
        input.branchName !== undefined
          ? input.branchName?.trim() || null
          : existing.branchName,
      ifscCode:
        input.ifscCode !== undefined
          ? input.ifscCode?.trim().toUpperCase() || null
          : existing.ifscCode,
      accountHolderName:
        input.accountHolderName !== undefined
          ? input.accountHolderName?.trim() || null
          : existing.accountHolderName,
      walletName:
        input.walletName !== undefined
          ? input.walletName?.trim() || null
          : existing.walletName,
      walletId:
        input.walletId !== undefined
          ? input.walletId?.trim() || null
          : existing.walletId,
      qrCode: qrCodeUrl,
      minAmount:
        input.minAmount !== undefined
          ? Number(input.minAmount)
          : existing.minAmount,
      maxAmount:
        input.maxAmount !== undefined
          ? Number(input.maxAmount)
          : existing.maxAmount,
      dailyLimit:
        input.dailyLimit !== undefined
          ? Number(input.dailyLimit)
          : existing.dailyLimit,
      instructions:
        input.instructions !== undefined
          ? input.instructions?.trim() || null
          : existing.instructions,
      ...countryMeta,
      isActive:
        input.isActive !== undefined
          ? input.isActive !== false && input.isActive !== "false"
          : existing.isActive,
      updatedBy: adminId || null,
    },
  });

  await logAction({
    actor: adminId || "system",
    actorRole: adminId ? "super_admin" : "system",
    action: "PAYMENT_DESTINATION_UPDATED",
    targetType: "PaymentDestination",
    targetId: updated.id,
  });

  const formatted = formatDestination(updated);
  emitRealtimeEvent({
    event: "destination:updated",
    includeAllVendors: true,
    payload: {
      action: "updated",
      destinationId: updated.id,
      countryIso: updated.countryIso,
    },
  });
  return formatted;
};

export const toggleDestinationActive = async (
  id: string,
  adminId?: string
): Promise<FormattedDestination> => {
  const existing = await prisma.paymentDestination.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Payment destination not found", 404);
  }

  const updated = await prisma.paymentDestination.update({
    where: { id },
    data: {
      isActive: !existing.isActive,
      updatedBy: adminId || null,
    },
  });

  const formatted = formatDestination(updated);
  emitRealtimeEvent({
    event: "destination:updated",
    includeAllVendors: true,
    payload: {
      action: "toggled",
      destinationId: updated.id,
      isActive: updated.isActive,
    },
  });
  return formatted;
};

export const deleteDestination = async (
  id: string,
  adminId?: string
): Promise<void> => {
  const existing = await prisma.paymentDestination.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Payment destination not found", 404);
  }

  const linkedConfirmations = await prisma.paymentConfirmation.count({
    where: { paymentDestinationId: id },
  });
  if (linkedConfirmations > 0) {
    await prisma.paymentDestination.update({
      where: { id },
      data: { isActive: false, updatedBy: adminId || null },
    });
    emitRealtimeEvent({
      event: "destination:updated",
      includeAllVendors: true,
      payload: {
        action: "deactivated",
        destinationId: id,
      },
    });
    return;
  }

  await prisma.paymentDestination.delete({ where: { id } });

  await logAction({
    actor: adminId || "system",
    actorRole: adminId ? "super_admin" : "system",
    action: "PAYMENT_DESTINATION_DELETED",
    targetType: "PaymentDestination",
    targetId: id,
    metadata: { name: existing.name },
  });

  emitRealtimeEvent({
    event: "destination:updated",
    includeAllVendors: true,
    payload: {
      action: "deleted",
      destinationId: id,
    },
  });
};

export const replaceAllWithCountryCatalog = async (adminId?: string) => {
  const seedDocs = buildPaymentDestinationSeedDocs(adminId);

  const result = await runTransaction(async (tx) => {
    const referenced = await tx.paymentConfirmation.findMany({
      distinct: ["paymentDestinationId"],
      select: { paymentDestinationId: true },
    });
    const referencedIds = referenced
      .map((r) => r.paymentDestinationId)
      .filter((id): id is string => Boolean(id));

    const deleted = await tx.paymentDestination.deleteMany({
      where:
        referencedIds.length > 0
          ? { id: { notIn: referencedIds } }
          : undefined,
    });

    if (referencedIds.length > 0) {
      await tx.paymentDestination.updateMany({
        where: { id: { in: referencedIds } },
        data: { isActive: false },
      });
    }

    const batchSize = 500;
    let insertedCount = 0;
    for (let i = 0; i < seedDocs.length; i += batchSize) {
      const chunk = seedDocs.slice(i, i + batchSize);
      const res = await tx.paymentDestination.createMany({ data: chunk });
      insertedCount += res.count;
    }

    await logAction({
      actor: adminId || "system",
      actorRole: adminId ? "super_admin" : "system",
      action: "PAYMENT_DESTINATIONS_CATALOG_RESET",
      targetType: "PaymentDestination",
      targetId: "catalog",
      metadata: {
        deletedCount: deleted.count,
        insertedCount,
      },
      db: tx,
    });

    return { deletedCount: deleted.count, insertedCount };
  });

  emitRealtimeEvent({
    event: "destination:updated",
    includeAllVendors: true,
    payload: {
      action: "catalog_reset",
      insertedCount: result.insertedCount,
    },
  });

  return result;
};

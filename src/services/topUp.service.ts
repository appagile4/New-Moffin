import crypto from "node:crypto";
import type {
  DestinationType,
  PaymentConfirmationStatus,
  PaymentMethodType,
  Prisma,
  TopUpRequestStatus,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { uploadAssetToCloudinary } from "../utils/cloudinaryUpload.js";
import { resolveVendorCountry } from "../utils/countryCodes.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { logAction } from "./audit.service.js";
import { moveVendorToEndOfQueue } from "./fcfs.service.js";
import { recalculateVendorMonthlyTier } from "./tierCalculation.service.js";
import { creditWallet } from "./wallet.service.js";

const generatePrefixedId = (prefix: string): string => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `${prefix}-${ts}-${rand}`;
};

interface DestinationAllocation {
  destinationId: string;
  amount: number;
  type: DestinationType;
  name: string;
}

interface TopUpAdminResponseJson {
  selectedDestinations?: string[];
  destinationAllocations?: DestinationAllocation[];
  approvedAmount?: number;
  adminMessage?: string;
  respondedBy?: string;
  respondedAt?: string;
}

const parseIdArray = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x).trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    }
  }
  return [];
};

export const createTopUpRequest = async (
  vendorId: string,
  payload: {
    requestedAmount?: number | string;
    preferredPaymentMethod?: string;
    requestedDestinationIds?: unknown;
    selectedDestinationIds?: unknown;
    selectedBankAccountId?: string;
    selectedBankAccountIds?: unknown;
    selectedWalletId?: string;
    selectedWalletIds?: unknown;
    notes?: string;
  }
) => {
  const requestedAmount = Number(payload.requestedAmount);
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    throw new AppError("requestedAmount must be greater than zero", 400);
  }

  const rawMethod = (payload.preferredPaymentMethod || "bank").toLowerCase();
  if (!["bank", "wallet", "both"].includes(rawMethod)) {
    throw new AppError(
      "preferredPaymentMethod must be 'bank', 'wallet', or 'both'",
      400
    );
  }
  const preferredPaymentMethod = rawMethod as PaymentMethodType;

  const vendor = await prisma.vendor.findUnique({
    where: { id: vendorId },
    include: {
      bankAccounts: { where: { isActive: true } },
      wallets: { where: { isActive: true } },
    },
  });
  if (!vendor || !vendor.isActive) {
    throw new AppError("Active vendor account not found", 404);
  }

  const vendorCountry = resolveVendorCountry(vendor);

  const requestedDestIds = [
    ...new Set([
      ...parseIdArray(payload.requestedDestinationIds),
      ...parseIdArray(payload.selectedDestinationIds),
    ]),
  ];

  let requestedDestinationsSnapshot: Array<Record<string, unknown>> = [];
  if (requestedDestIds.length > 0) {
    const dests = await prisma.paymentDestination.findMany({
      where: {
        id: { in: requestedDestIds },
        isActive: true,
      },
    });
    if (dests.length !== requestedDestIds.length) {
      throw new AppError(
        "One or more selected payment destinations are invalid or inactive",
        400
      );
    }

    for (const dest of dests) {
      if (
        preferredPaymentMethod !== "both" &&
        dest.type !== preferredPaymentMethod
      ) {
        throw new AppError(
          `Destination "${dest.name}" (${dest.type}) does not match preferredPaymentMethod "${preferredPaymentMethod}"`,
          400
        );
      }
      if (dest.countryIso && dest.countryIso !== vendorCountry.iso2) {
        throw new AppError(
          `Destination "${dest.name}" belongs to ${dest.countryIso}, not ${vendorCountry.iso2}`,
          400
        );
      }
    }

    requestedDestinationsSnapshot = dests.map((dest) => ({
      destinationId: dest.id,
      type: dest.type,
      name: dest.name,
      bankName: dest.bankName,
      walletName: dest.walletName,
      countryIso: dest.countryIso,
      countryCode: dest.countryCode,
      countryName: dest.countryName,
    }));
  }

  const selectedBankIds = [
    ...new Set([
      ...(payload.selectedBankAccountId ? [payload.selectedBankAccountId] : []),
      ...parseIdArray(payload.selectedBankAccountIds),
    ]),
  ];

  const selectedWalletIds = [
    ...new Set([
      ...(payload.selectedWalletId ? [payload.selectedWalletId] : []),
      ...parseIdArray(payload.selectedWalletIds),
    ]),
  ];

  const matchedBanks =
    selectedBankIds.length > 0
      ? vendor.bankAccounts.filter((b) => selectedBankIds.includes(b.id))
      : preferredPaymentMethod === "bank" || preferredPaymentMethod === "both"
        ? vendor.bankAccounts
        : [];

  const matchedWallets =
    selectedWalletIds.length > 0
      ? vendor.wallets.filter((w) => selectedWalletIds.includes(w.id))
      : preferredPaymentMethod === "wallet" || preferredPaymentMethod === "both"
        ? vendor.wallets
        : [];

  const created = await prisma.topUpRequest.create({
    data: {
      topUpId: generatePrefixedId("TOP"),
      vendorId,
      requestedAmount,
      preferredPaymentMethod,
      selectedBankAccountId: matchedBanks[0]?.id ?? null,
      selectedBankAccountIds: matchedBanks.map((b) => b.id),
      selectedWalletId: matchedWallets[0]?.id ?? null,
      selectedWalletIds: matchedWallets.map((w) => w.id),
      vendorBankDetails: matchedBanks.map((b) => ({
        bankName: b.bankName,
        accountNumber: b.accountNumber,
        ifscCode: b.ifscCode,
        branchName: b.branchName,
        accountHolderName: b.accountHolderName,
      })),
      vendorWalletDetails: matchedWallets.map((w) => ({
        walletName: w.walletName,
        walletId: w.walletId,
        qrCode: w.qrCode,
      })),
      countryName: vendorCountry.name,
      countryIso: vendorCountry.iso2,
      countryCode: vendorCountry.dialCode,
      requestedDestinationIds: requestedDestIds,
      requestedDestinationsSnapshot:
        requestedDestinationsSnapshot as Prisma.InputJsonValue,
      notes: payload.notes?.trim() || null,
      status: "PENDING_ADMIN_RESPONSE",
    },
  });

  await logAction({
    actor: vendorId,
    actorRole: "vendor",
    action: "TOPUP_REQUEST_CREATED",
    targetType: "TopUpRequest",
    targetId: created.id,
    metadata: {
      topUpId: created.topUpId,
      requestedAmount,
      preferredPaymentMethod,
      requestedDestinationIds: requestedDestIds,
    },
  });

  return {
    topUpRequestId: created.id,
    topUpId: created.topUpId,
    requestedAmount: created.requestedAmount,
    preferredPaymentMethod: created.preferredPaymentMethod,
    countryIso: created.countryIso,
    countryCode: created.countryCode,
    countryName: created.countryName,
    requestedDestinationIds: requestedDestIds,
    status: created.status,
    createdAt: created.createdAt,
  };
};

export const getVendorTopUps = async (
  vendorId: string,
  query: { page?: unknown; limit?: unknown; status?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    10,
    100
  );

  const where: Prisma.TopUpRequestWhereInput = { vendorId };
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as TopUpRequestStatus;
  }

  const [topUps, total] = await Promise.all([
    prisma.topUpRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        confirmations: {
          orderBy: { createdAt: "desc" },
          include: { destination: true },
        },
      },
    }),
    prisma.topUpRequest.count({ where }),
  ]);

  return {
    topUps,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getTopUpById = async (topUpId: string, vendorId?: string) => {
  const topUp = await prisma.topUpRequest.findFirst({
    where: {
      id: topUpId,
      ...(vendorId ? { vendorId } : {}),
    },
    include: {
      vendor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobileNumber: true,
        },
      },
      confirmations: {
        orderBy: { createdAt: "desc" },
        include: { destination: true },
      },
    },
  });

  if (!topUp) {
    throw new AppError("Top-up request not found", 404);
  }
  return topUp;
};

export const getAllTopUpsAdmin = async (
  query: {
    page?: unknown;
    limit?: unknown;
    status?: unknown;
    vendorId?: unknown;
  } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.TopUpRequestWhereInput = {};
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as TopUpRequestStatus;
  }
  if (typeof query.vendorId === "string" && query.vendorId.trim()) {
    where.vendorId = query.vendorId.trim();
  }

  const [topUps, total] = await Promise.all([
    prisma.topUpRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        vendor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            mobileNumber: true,
          },
        },
        confirmations: {
          orderBy: { createdAt: "desc" },
          include: { destination: true },
        },
      },
    }),
    prisma.topUpRequest.count({ where }),
  ]);

  return {
    topUps,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const adminRespondTopUp = async (
  topUpRequestId: string,
  adminId: string,
  payload: {
    selectedDestinationIds?: unknown;
    selectedDestinations?: unknown;
    destinationAllocations?: unknown;
    allocations?: unknown;
    paymentDestinationId?: string;
    destinationId?: string;
    destinationIds?: unknown;
    approvedAmount?: number | string;
    adminMessage?: string;
    adminNotes?: string;
    notes?: string;
  }
) => {
  const topUp = await prisma.topUpRequest.findUnique({
    where: { id: topUpRequestId },
  });
  if (!topUp) {
    throw new AppError("Top-up request not found", 404);
  }
  if (
    topUp.status !== "PENDING_ADMIN_RESPONSE" &&
    topUp.status !== "AWAITING_PAYMENT"
  ) {
    throw new AppError(
      `Cannot respond to top-up request with status ${topUp.status}`,
      400
    );
  }

  const rawAllocations = payload.destinationAllocations ?? payload.allocations;
  const parsedAllocations = Array.isArray(rawAllocations)
    ? (rawAllocations as Array<{ destinationId?: string; amount?: number }>)
    : [];

  let destIds = [
    ...new Set([
      ...parseIdArray(payload.selectedDestinationIds),
      ...parseIdArray(payload.selectedDestinations),
      ...parseIdArray(payload.destinationIds),
      ...(payload.paymentDestinationId ? [payload.paymentDestinationId] : []),
      ...(payload.destinationId ? [payload.destinationId] : []),
      ...parsedAllocations.map((a) => String(a.destinationId || "").trim()).filter(Boolean),
    ]),
  ];

  if (destIds.length === 0) {
    throw new AppError(
      "At least one payment destination ID must be selected",
      400
    );
  }

  const destinations = await prisma.paymentDestination.findMany({
    where: {
      id: { in: destIds },
      isActive: true,
    },
  });
  if (destinations.length !== destIds.length) {
    throw new AppError(
      "One or more selected destinations were not found or are inactive",
      400
    );
  }

  const destMap = new Map(destinations.map((d) => [d.id, d]));
  const approvedAmount = Number(payload.approvedAmount ?? topUp.requestedAmount);
  if (!Number.isFinite(approvedAmount) || approvedAmount <= 0) {
    throw new AppError("approvedAmount must be positive", 400);
  }

  const destinationAllocations: DestinationAllocation[] = [];
  if (parsedAllocations.length > 0) {
    const seen = new Set<string>();
    let splitSum = 0;

    for (const item of parsedAllocations) {
      const destId = String(item.destinationId || "").trim();
      const amount = Number(item.amount);
      if (!destId || seen.has(destId)) {
        throw new AppError("Duplicate or missing destinationId in allocations", 400);
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new AppError("Each split allocation amount must be > 0", 400);
      }
      const dest = destMap.get(destId);
      if (!dest) {
        throw new AppError(`Invalid destination in allocation: ${destId}`, 400);
      }
      seen.add(destId);
      splitSum += amount;
      destinationAllocations.push({
        destinationId: dest.id,
        amount,
        type: dest.type,
        name: dest.name,
      });
    }

    if (seen.size !== destIds.length) {
      throw new AppError(
        "destinationAllocations must exactly match selected destination IDs",
        400
      );
    }
    if (Math.abs(splitSum - approvedAmount) > 0.01) {
      throw new AppError(
        `Split allocations sum (${splitSum}) must equal approvedAmount (${approvedAmount})`,
        400
      );
    }
    destIds = destinationAllocations.map((a) => a.destinationId);
  }

  const adminMessage =
    payload.adminMessage?.trim() ||
    payload.adminNotes?.trim() ||
    payload.notes?.trim() ||
    null;

  const adminResponse: TopUpAdminResponseJson = {
    selectedDestinations: destIds,
    destinationAllocations,
    approvedAmount,
    ...(adminMessage ? { adminMessage } : {}),
    respondedBy: adminId,
    respondedAt: new Date().toISOString(),
  };

  const updated = await prisma.topUpRequest.update({
    where: { id: topUpRequestId },
    data: {
      status: "AWAITING_PAYMENT",
      adminResponse: adminResponse as Prisma.InputJsonValue,
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "TOPUP_ADMIN_RESPONDED",
    targetType: "TopUpRequest",
    targetId: updated.id,
    metadata: {
      topUpId: updated.topUpId,
      approvedAmount,
      selectedDestinations: destIds,
      destinationAllocations,
    },
  });

  return {
    topUpRequestId: updated.id,
    topUpId: updated.topUpId,
    status: updated.status,
    approvedAmount,
    selectedDestinations: destIds,
    destinationAllocations,
  };
};

export const checkTransactionIdAvailable = async (transactionId: string) => {
  const cleanId = transactionId.trim();
  if (!cleanId) {
    throw new AppError("transactionId is required", 400);
  }
  const existing = await prisma.paymentConfirmation.findUnique({
    where: { transactionId: cleanId },
    select: { id: true },
  });
  return {
    isUnique: !existing,
    message: existing
      ? "Transaction ID / UTR has already been submitted"
      : "Transaction ID is available",
  };
};

export const submitPaymentConfirmation = async (
  vendorId: string,
  topUpRequestId: string,
  payload: {
    amountPaid?: number | string;
    paymentDestinationId?: string;
    paymentMethod?: string;
    transactionId?: string;
    transactionDate?: string;
    note?: string;
  },
  file?: { buffer: Buffer; mimetype?: string } | null
) => {
  const topUp = await prisma.topUpRequest.findFirst({
    where: { id: topUpRequestId, vendorId },
    include: { confirmations: true },
  });
  if (!topUp) {
    throw new AppError("Top-up request not found", 404);
  }

  if (!file?.buffer) {
    throw new AppError("Payment proof screenshot or PDF is required", 400);
  }

  const amountPaid = Number(payload.amountPaid);
  if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
    throw new AppError("amountPaid must be greater than zero", 400);
  }

  const paymentDestinationId = payload.paymentDestinationId?.trim();
  if (!paymentDestinationId) {
    throw new AppError("paymentDestinationId is required", 400);
  }

  const transactionId = payload.transactionId?.trim();
  if (!transactionId) {
    throw new AppError("transactionId (UTR / Reference) is required", 400);
  }

  const dupTx = await prisma.paymentConfirmation.findUnique({
    where: { transactionId },
    select: { id: true },
  });
  if (dupTx) {
    throw new AppError("This transactionId has already been submitted", 400);
  }

  const destination = await prisma.paymentDestination.findFirst({
    where: { id: paymentDestinationId, isActive: true },
  });
  if (!destination) {
    throw new AppError("Selected payment destination is invalid or inactive", 400);
  }

  const adminResponse = (topUp.adminResponse ?? {}) as TopUpAdminResponseJson;
  const allocations = adminResponse.destinationAllocations ?? [];
  const isSplit = allocations.length > 0;

  if (isSplit) {
    if (
      topUp.status === "COMPLETED" ||
      topUp.status === "CANCELLED" ||
      topUp.status === "PENDING_ADMIN_RESPONSE"
    ) {
      throw new AppError(
        `Cannot submit payment when top-up status is ${topUp.status}`,
        400
      );
    }
    const matchingAlloc = allocations.find(
      (a) => a.destinationId === paymentDestinationId
    );
    if (!matchingAlloc) {
      throw new AppError(
        "Selected destination is not part of the admin-assigned split",
        400
      );
    }
    const existingForDest = topUp.confirmations.find(
      (c) =>
        c.paymentDestinationId === paymentDestinationId &&
        (c.status === "PAYMENT_SUBMITTED" || c.status === "APPROVED")
    );
    if (existingForDest) {
      throw new AppError(
        "A payment confirmation for this destination is already submitted or approved",
        400
      );
    }
  } else if (
    topUp.status !== "AWAITING_PAYMENT" &&
    topUp.status !== "REJECTED"
  ) {
    throw new AppError(
      `Cannot submit payment confirmation while request status is ${topUp.status}`,
      400
    );
  }

  const uploadedProof = await uploadAssetToCloudinary(
    file.buffer,
    "moffin_vendors/payment_proofs",
    file.mimetype
  );

  const method =
    payload.paymentMethod?.toLowerCase() === "wallet" ||
    payload.paymentMethod?.toLowerCase() === "bank"
      ? (payload.paymentMethod.toLowerCase() as DestinationType)
      : destination.type;

  const created = await runTransaction(async (tx) => {
    const confirmation = await tx.paymentConfirmation.create({
      data: {
        confirmationId: generatePrefixedId("CONF"),
        topUpRequestId: topUp.id,
        vendorId,
        amountPaid,
        paymentDestinationId: destination.id,
        paymentMethod: method,
        transactionId,
        transactionDate: payload.transactionDate
          ? new Date(payload.transactionDate)
          : new Date(),
        paymentProof: uploadedProof.secure_url,
        note: payload.note?.trim() || null,
        status: "PAYMENT_SUBMITTED",
      },
    });

    let nextTopUpStatus: TopUpRequestStatus = "PAYMENT_SUBMITTED";
    if (isSplit) {
      const targetAmount =
        Number(adminResponse.approvedAmount || 0) || topUp.requestedAmount;
      const activeConfirmations = [
        ...topUp.confirmations.filter(
          (c) => c.status === "PAYMENT_SUBMITTED" || c.status === "APPROVED"
        ),
        confirmation,
      ];
      const coveredSum = activeConfirmations.reduce(
        (sum, c) => sum + c.amountPaid,
        0
      );
      const allCovered = allocations.every((alloc) =>
        activeConfirmations.some(
          (c) => c.paymentDestinationId === alloc.destinationId
        )
      );
      nextTopUpStatus =
        allCovered || coveredSum >= targetAmount - 0.01
          ? "PAYMENT_SUBMITTED"
          : "AWAITING_PAYMENT";
    }

    await tx.topUpRequest.update({
      where: { id: topUp.id },
      data: {
        status: nextTopUpStatus,
        paymentConfirmationId: confirmation.id,
      },
    });

    await logAction({
      actor: vendorId,
      actorRole: "vendor",
      action: "PAYMENT_CONFIRMATION_SUBMITTED",
      targetType: "PaymentConfirmation",
      targetId: confirmation.id,
      metadata: {
        confirmationId: confirmation.confirmationId,
        topUpRequestId: topUp.id,
        amountPaid,
        transactionId,
        paymentDestinationId: destination.id,
      },
      db: tx,
    });

    return confirmation;
  });

  return {
    confirmationId: created.confirmationId,
    id: created.id,
    status: created.status,
    amountPaid: created.amountPaid,
    transactionId: created.transactionId,
    paymentProof: created.paymentProof,
  };
};

export const getVendorConfirmations = async (
  vendorId: string,
  query: { page?: unknown; limit?: unknown; status?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    10,
    100
  );

  const where: Prisma.PaymentConfirmationWhereInput = { vendorId };
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as PaymentConfirmationStatus;
  }

  const [confirmations, total] = await Promise.all([
    prisma.paymentConfirmation.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        topUpRequest: true,
        destination: true,
      },
    }),
    prisma.paymentConfirmation.count({ where }),
  ]);

  return {
    confirmations,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getPaymentConfirmationById = async (
  id: string,
  vendorId?: string
) => {
  const confirmation = await prisma.paymentConfirmation.findFirst({
    where: {
      id,
      ...(vendorId ? { vendorId } : {}),
    },
    include: {
      topUpRequest: true,
      destination: true,
      vendor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobileNumber: true,
        },
      },
    },
  });

  if (!confirmation) {
    throw new AppError("Payment confirmation not found", 404);
  }
  return confirmation;
};

export const getAllConfirmationsAdmin = async (
  query: { page?: unknown; limit?: unknown; status?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.PaymentConfirmationWhereInput = {};
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as PaymentConfirmationStatus;
  }

  const [confirmations, total] = await Promise.all([
    prisma.paymentConfirmation.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        vendor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            mobileNumber: true,
          },
        },
        topUpRequest: true,
        destination: true,
      },
    }),
    prisma.paymentConfirmation.count({ where }),
  ]);

  return {
    confirmations,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const adminApprovePayment = async (
  confirmationId: string,
  adminId: string
) => {
  return runTransaction(async (tx) => {
    const confirmation = await tx.paymentConfirmation.findUnique({
      where: { id: confirmationId },
      include: { topUpRequest: true },
    });
    if (!confirmation) {
      throw new AppError("Payment confirmation not found", 404);
    }
    if (confirmation.status !== "PAYMENT_SUBMITTED") {
      throw new AppError(
        `Cannot approve confirmation with status ${confirmation.status}`,
        400
      );
    }

    const updatedConfirmation = await tx.paymentConfirmation.update({
      where: { id: confirmation.id },
      data: {
        status: "APPROVED",
        verifiedBy: adminId,
        verifiedAt: new Date(),
      },
    });

    const topUp = confirmation.topUpRequest;
    const adminResponse = (topUp.adminResponse ?? {}) as TopUpAdminResponseJson;
    const isSplit = (adminResponse.destinationAllocations ?? []).length > 0;
    let nextTopUpStatus: TopUpRequestStatus = "COMPLETED";

    if (isSplit) {
      const siblingConfirmations = await tx.paymentConfirmation.findMany({
        where: { topUpRequestId: topUp.id },
      });
      const approvedTotal = siblingConfirmations
        .filter((c) => c.status === "APPROVED")
        .reduce((sum, c) => sum + c.amountPaid, 0);
      const pendingExist = siblingConfirmations.some(
        (c) => c.status === "PAYMENT_SUBMITTED"
      );
      const targetAmount =
        Number(adminResponse.approvedAmount || 0) || topUp.requestedAmount;

      nextTopUpStatus =
        approvedTotal >= targetAmount - 0.01
          ? "COMPLETED"
          : pendingExist
            ? "PAYMENT_SUBMITTED"
            : "AWAITING_PAYMENT";
    }

    await tx.topUpRequest.update({
      where: { id: topUp.id },
      data: { status: nextTopUpStatus },
    });

    const { wallet, transaction } = await creditWallet({
      vendorId: confirmation.vendorId,
      amount: confirmation.amountPaid,
      transactionType: "CREDIT_TOPUP",
      referenceType: "PaymentConfirmation",
      referenceId: confirmation.id,
      description: `Top-up approved (${confirmation.confirmationId}, UTR: ${confirmation.transactionId})`,
      createdBy: adminId,
      db: tx,
      skipTierRecalc: true,
    });

    await moveVendorToEndOfQueue(confirmation.vendorId, tx);

    await recalculateVendorMonthlyTier(confirmation.vendorId, {
      topUpAmount: confirmation.amountPaid,
      reason: `Payment ${confirmation.confirmationId} approved`,
      db: tx,
    });

    await logAction({
      actor: adminId,
      actorRole: "super_admin",
      action: "PAYMENT_APPROVED_AND_CREDITED",
      targetType: "PaymentConfirmation",
      targetId: confirmation.id,
      metadata: {
        confirmationId: updatedConfirmation.confirmationId,
        creditedAmount: confirmation.amountPaid,
        vendorId: confirmation.vendorId,
        walletBalance: wallet.balance,
        transactionNumber: transaction.transactionNumber,
      },
      db: tx,
    });

    return {
      status: updatedConfirmation.status,
      creditedAmount: confirmation.amountPaid,
      vendorId: confirmation.vendorId,
      walletBalance: wallet.balance,
      transactionNumber: transaction.transactionNumber,
    };
  });
};

export const adminRejectPayment = async (
  confirmationId: string,
  adminId: string,
  rejectionReason?: string
) => {
  const reason = rejectionReason?.trim();
  if (!reason) {
    throw new AppError("rejectionReason is required", 400);
  }

  return runTransaction(async (tx) => {
    const confirmation = await tx.paymentConfirmation.findUnique({
      where: { id: confirmationId },
      include: { topUpRequest: true },
    });
    if (!confirmation) {
      throw new AppError("Payment confirmation not found", 404);
    }
    if (confirmation.status === "APPROVED") {
      throw new AppError("Cannot reject an already approved payment", 400);
    }

    const updated = await tx.paymentConfirmation.update({
      where: { id: confirmation.id },
      data: {
        status: "REJECTED",
        verifiedBy: adminId,
        verifiedAt: new Date(),
        rejectionReason: reason,
      },
    });

    const topUp = confirmation.topUpRequest;
    const adminResponse = (topUp.adminResponse ?? {}) as TopUpAdminResponseJson;
    const isSplit = (adminResponse.destinationAllocations ?? []).length > 0;
    let nextTopUpStatus: TopUpRequestStatus = "REJECTED";

    if (isSplit) {
      const siblings = await tx.paymentConfirmation.findMany({
        where: { topUpRequestId: topUp.id },
      });
      if (siblings.some((c) => c.status === "PAYMENT_SUBMITTED")) {
        nextTopUpStatus = "PAYMENT_SUBMITTED";
      } else {
        nextTopUpStatus = "AWAITING_PAYMENT";
      }
    }

    await tx.topUpRequest.update({
      where: { id: topUp.id },
      data: { status: nextTopUpStatus },
    });

    await logAction({
      actor: adminId,
      actorRole: "super_admin",
      action: "PAYMENT_REJECTED",
      targetType: "PaymentConfirmation",
      targetId: confirmation.id,
      metadata: {
        confirmationId: updated.confirmationId,
        rejectionReason: reason,
      },
      db: tx,
    });

    return {
      confirmationId: updated.confirmationId,
      status: updated.status,
      rejectionReason: updated.rejectionReason,
    };
  });
};

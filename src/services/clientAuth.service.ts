import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { ClientAccount } from "@prisma/client";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { logAction } from "./audit.service.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type SafeClient = Omit<ClientAccount, "passwordHash">;

export const sanitizeClientRecord = <T extends ClientAccount>(
  client: T
): Omit<T, "passwordHash"> => {
  const { passwordHash: _passwordHash, ...safe } = client;
  return safe;
};

export const generateClientToken = (client: {
  id: string;
  email: string;
}): string => {
  const signOptions: SignOptions = {
    expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"],
  };
  return jwt.sign(
    { id: client.id, role: "client", email: client.email },
    env.jwtSecret,
    signOptions
  );
};

const formatTelegramIds = (telegramIds: unknown): string[] => {
  if (Array.isArray(telegramIds)) {
    return telegramIds
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
  }
  if (typeof telegramIds === "string" && telegramIds.trim()) {
    return telegramIds
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
};

export const registerClient = async (payload: {
  firstName?: unknown;
  lastName?: unknown;
  email?: unknown;
  password?: unknown;
  mobile?: unknown;
  mobileNumber?: unknown;
  whatsappNumber?: unknown;
  alternativeMobileNumber?: unknown;
  platformUrl?: unknown;
  businessType?: unknown;
  telegramIds?: unknown;
  ipAddress?: string | null;
}) => {
  const firstName = typeof payload.firstName === "string" ? payload.firstName.trim() : "";
  const lastName = typeof payload.lastName === "string" ? payload.lastName.trim() : "";
  const rawEmail = typeof payload.email === "string" ? payload.email : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const rawMobile = payload.mobile ?? payload.mobileNumber;
  const cleanMobile = rawMobile ? String(rawMobile).trim() : "";

  if (!firstName || !lastName || !rawEmail || !password || !cleanMobile) {
    throw new AppError(
      "Please provide all required fields (firstName, lastName, email, password, mobile)",
      400
    );
  }

  if (password.length < 6) {
    throw new AppError("Password must be at least 6 characters long", 400);
  }

  const cleanEmail = rawEmail.toLowerCase().trim();
  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw new AppError("Please provide a valid email address", 400);
  }

  const [existingEmail, existingMobile] = await Promise.all([
    prisma.clientAccount.findUnique({ where: { email: cleanEmail } }),
    prisma.clientAccount.findFirst({ where: { mobile: cleanMobile } }),
  ]);

  if (existingEmail) {
    throw new AppError("A client with this email address already exists", 409);
  }
  if (existingMobile) {
    throw new AppError("A client with this mobile number already exists", 409);
  }

  const cleanWhatsapp =
    typeof payload.whatsappNumber === "string" && payload.whatsappNumber.trim()
      ? payload.whatsappNumber.trim()
      : null;
  const cleanAltMobile =
    typeof payload.alternativeMobileNumber === "string" &&
    payload.alternativeMobileNumber.trim()
      ? payload.alternativeMobileNumber.trim()
      : null;
  const cleanPlatformUrl =
    typeof payload.platformUrl === "string" && payload.platformUrl.trim()
      ? payload.platformUrl.trim()
      : null;
  const cleanBusinessType =
    typeof payload.businessType === "string" && payload.businessType.trim()
      ? payload.businessType.trim()
      : null;
  const cleanTelegramIds = formatTelegramIds(payload.telegramIds);

  const passwordHash = await bcrypt.hash(password, 10);

  const newClient = await prisma.clientAccount.create({
    data: {
      firstName,
      lastName,
      email: cleanEmail,
      mobile: cleanMobile,
      whatsappNumber: cleanWhatsapp,
      alternativeMobileNumber: cleanAltMobile,
      platformUrl: cleanPlatformUrl,
      businessType: cleanBusinessType,
      telegramIds: cleanTelegramIds,
      passwordHash,
      role: "client",
      status: "active",
      isActive: true,
      isBlocked: false,
      isVerified: true,
    },
  });

  await logAction({
    actor: newClient.id,
    actorRole: "client",
    action: "CLIENT_REGISTERED",
    targetType: "Client",
    targetId: newClient.id,
    metadata: {
      email: cleanEmail,
      mobile: cleanMobile,
      platformUrl: cleanPlatformUrl,
      businessType: cleanBusinessType,
      telegramCount: cleanTelegramIds.length,
    },
    ipAddress: payload.ipAddress ?? null,
  });

  const token = generateClientToken(newClient);
  return {
    token,
    client: sanitizeClientRecord(newClient),
  };
};

export const loginClient = async (payload: {
  email?: unknown;
  password?: unknown;
  ipAddress?: string | null;
}) => {
  const rawEmail = typeof payload.email === "string" ? payload.email : "";
  const password = typeof payload.password === "string" ? payload.password : "";

  if (!rawEmail || !password) {
    throw new AppError("Please provide both email and password", 400);
  }

  const cleanEmail = rawEmail.toLowerCase().trim();
  const client = await prisma.clientAccount.findUnique({
    where: { email: cleanEmail },
  });

  if (!client || !client.passwordHash) {
    throw new AppError("Invalid email or password credentials", 401);
  }

  if (client.isBlocked || client.status === "blocked") {
    throw new AppError(
      "Your account has been blocked. Please contact support.",
      403
    );
  }

  if (!client.isActive || client.status === "inactive") {
    throw new AppError(
      "Your account is deactivated. Please contact support.",
      403
    );
  }

  const isMatch = await bcrypt.compare(password, client.passwordHash);
  if (!isMatch) {
    throw new AppError("Invalid email or password credentials", 401);
  }

  const updated = await prisma.clientAccount.update({
    where: { id: client.id },
    data: { lastLoginAt: new Date() },
  });

  await logAction({
    actor: client.id,
    actorRole: "client",
    action: "CLIENT_LOGGED_IN",
    targetType: "Client",
    targetId: client.id,
    metadata: { email: cleanEmail },
    ipAddress: payload.ipAddress ?? null,
  });

  const token = generateClientToken(updated);
  return {
    token,
    client: sanitizeClientRecord(updated),
  };
};

export const getClientProfile = async (clientId: string) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid authenticated client ID", 400);
  }

  const [client, approvedTxs, approvedWithdrawals] = await Promise.all([
    prisma.clientAccount.findUnique({
      where: { id: clientId },
      include: {
        bankAccounts: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
        wallets: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
      },
    }),
    prisma.clientTransaction.findMany({
      where: {
        clientId,
        status: { in: ["APPROVED", "COMPLETED"] },
      },
      select: {
        approvedAmount: true,
        submittedAmount: true,
        requestedAmount: true,
      },
    }),
    prisma.clientWithdrawal.aggregate({
      where: { clientId, status: "APPROVED" },
      _sum: { amount: true },
    }),
  ]);

  if (!client) {
    throw new AppError("Client profile not found", 404);
  }

  const totalEarnings = approvedTxs.reduce(
    (sum, tx) =>
      sum + Number(tx.approvedAmount || tx.submittedAmount || tx.requestedAmount || 0),
    0
  );
  const totalWithdrawn = Number(approvedWithdrawals._sum.amount ?? 0);

  return {
    ...sanitizeClientRecord(client),
    totalEarnings: Number(totalEarnings.toFixed(2)),
    totalWithdrawn: Number(totalWithdrawn.toFixed(2)),
  };
};

export const updateClientProfile = async (
  clientId: string,
  payload: Record<string, unknown>
) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid authenticated client ID", 400);
  }

  const existing = await prisma.clientAccount.findUnique({
    where: { id: clientId },
  });
  if (!existing) {
    throw new AppError("Client profile not found", 404);
  }

  const updated = await prisma.clientAccount.update({
    where: { id: clientId },
    data: {
      ...(typeof payload.firstName === "string"
        ? { firstName: payload.firstName.trim() }
        : {}),
      ...(typeof payload.lastName === "string"
        ? { lastName: payload.lastName.trim() }
        : {}),
      ...(payload.whatsappNumber !== undefined
        ? {
            whatsappNumber:
              typeof payload.whatsappNumber === "string" &&
              payload.whatsappNumber.trim()
                ? payload.whatsappNumber.trim()
                : null,
          }
        : {}),
      ...(payload.alternativeMobileNumber !== undefined
        ? {
            alternativeMobileNumber:
              typeof payload.alternativeMobileNumber === "string" &&
              payload.alternativeMobileNumber.trim()
                ? payload.alternativeMobileNumber.trim()
                : null,
          }
        : {}),
      ...(payload.platformUrl !== undefined
        ? {
            platformUrl:
              typeof payload.platformUrl === "string" && payload.platformUrl.trim()
                ? payload.platformUrl.trim()
                : null,
          }
        : {}),
      ...(payload.businessType !== undefined
        ? {
            businessType:
              typeof payload.businessType === "string" && payload.businessType.trim()
                ? payload.businessType.trim()
                : null,
          }
        : {}),
      ...(payload.telegramIds !== undefined
        ? { telegramIds: formatTelegramIds(payload.telegramIds) }
        : {}),
    },
  });

  return sanitizeClientRecord(updated);
};

// =============================================================================
// Client Bank Accounts CRUD
// =============================================================================

export const getClientBankAccounts = async (clientId: string) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid authenticated client ID", 400);
  }

  const client = await prisma.clientAccount.findUnique({
    where: { id: clientId },
    select: { id: true },
  });
  if (!client) {
    throw new AppError("Client not found", 404);
  }

  return prisma.clientBankAccount.findMany({
    where: { clientId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
};

export const addClientBankAccount = async (
  clientId: string,
  payload: {
    accountNumber?: unknown;
    ifscCode?: unknown;
    bankName?: unknown;
    accountHolderName?: unknown;
    branchName?: unknown;
    isDefault?: unknown;
  }
) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid authenticated client ID", 400);
  }

  const accountNumber =
    typeof payload.accountNumber === "string" ? payload.accountNumber.trim() : "";
  const ifscCode =
    typeof payload.ifscCode === "string"
      ? payload.ifscCode.trim().toUpperCase()
      : "";
  const bankName =
    typeof payload.bankName === "string" ? payload.bankName.trim() : "";
  const accountHolderName =
    typeof payload.accountHolderName === "string"
      ? payload.accountHolderName.trim()
      : "";
  const branchName =
    typeof payload.branchName === "string" ? payload.branchName.trim() : "";

  if (!accountNumber || !ifscCode || !bankName || !accountHolderName) {
    throw new AppError(
      "Account number, IFSC code, bank name, and account holder name are required",
      400
    );
  }

  return runTransaction(async (tx) => {
    const existingCount = await tx.clientBankAccount.count({
      where: { clientId },
    });
    const shouldBeDefault =
      payload.isDefault === true ||
      payload.isDefault === "true" ||
      existingCount === 0;

    if (shouldBeDefault && existingCount > 0) {
      await tx.clientBankAccount.updateMany({
        where: { clientId },
        data: { isDefault: false },
      });
    }

    const bankAccount = await tx.clientBankAccount.create({
      data: {
        clientId,
        accountNumber,
        ifscCode,
        bankName,
        accountHolderName,
        branchName,
        isDefault: shouldBeDefault,
        isActive: true,
      },
    });

    const bankAccounts = await tx.clientBankAccount.findMany({
      where: { clientId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { bankAccount, bankAccounts };
  });
};

export const updateClientBankAccount = async (
  clientId: string,
  bankAccountId: string,
  payload: Record<string, unknown>
) => {
  if (!isValidUuid(clientId) || !isValidUuid(bankAccountId)) {
    throw new AppError("Invalid client ID or bank account ID", 400);
  }

  return runTransaction(async (tx) => {
    const existing = await tx.clientBankAccount.findFirst({
      where: { id: bankAccountId, clientId },
    });
    if (!existing) {
      throw new AppError("Bank account not found", 404);
    }

    const makeDefault = payload.isDefault === true || payload.isDefault === "true";
    if (makeDefault) {
      await tx.clientBankAccount.updateMany({
        where: { clientId },
        data: { isDefault: false },
      });
    }

    const bankAccount = await tx.clientBankAccount.update({
      where: { id: bankAccountId },
      data: {
        ...(typeof payload.accountNumber === "string"
          ? { accountNumber: payload.accountNumber.trim() }
          : {}),
        ...(typeof payload.ifscCode === "string"
          ? { ifscCode: payload.ifscCode.trim().toUpperCase() }
          : {}),
        ...(typeof payload.bankName === "string"
          ? { bankName: payload.bankName.trim() }
          : {}),
        ...(typeof payload.accountHolderName === "string"
          ? { accountHolderName: payload.accountHolderName.trim() }
          : {}),
        ...(typeof payload.branchName === "string"
          ? { branchName: payload.branchName.trim() }
          : {}),
        ...(payload.isActive !== undefined
          ? {
              isActive:
                payload.isActive === true || payload.isActive === "true",
            }
          : {}),
        ...(makeDefault ? { isDefault: true } : {}),
      },
    });

    const bankAccounts = await tx.clientBankAccount.findMany({
      where: { clientId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { bankAccount, bankAccounts };
  });
};

export const deleteClientBankAccount = async (
  clientId: string,
  bankAccountId: string
) => {
  if (!isValidUuid(clientId) || !isValidUuid(bankAccountId)) {
    throw new AppError("Invalid client ID or bank account ID", 400);
  }

  return runTransaction(async (tx) => {
    const existing = await tx.clientBankAccount.findFirst({
      where: { id: bankAccountId, clientId },
    });
    if (!existing) {
      throw new AppError("Bank account not found", 404);
    }

    await tx.clientBankAccount.delete({ where: { id: bankAccountId } });

    const remaining = await tx.clientBankAccount.findMany({
      where: { clientId },
      orderBy: [{ createdAt: "asc" }],
    });

    if (existing.isDefault && remaining.length > 0) {
      await tx.clientBankAccount.update({
        where: { id: remaining[0].id },
        data: { isDefault: true },
      });
    }

    return tx.clientBankAccount.findMany({
      where: { clientId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
  });
};

export const setDefaultClientBankAccount = async (
  clientId: string,
  bankAccountId: string
) => {
  if (!isValidUuid(clientId) || !isValidUuid(bankAccountId)) {
    throw new AppError("Invalid client ID or bank account ID", 400);
  }

  return runTransaction(async (tx) => {
    const existing = await tx.clientBankAccount.findFirst({
      where: { id: bankAccountId, clientId },
    });
    if (!existing) {
      throw new AppError("Bank account not found", 404);
    }

    await tx.clientBankAccount.updateMany({
      where: { clientId },
      data: { isDefault: false },
    });

    const bankAccount = await tx.clientBankAccount.update({
      where: { id: bankAccountId },
      data: { isDefault: true },
    });

    const bankAccounts = await tx.clientBankAccount.findMany({
      where: { clientId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { bankAccount, bankAccounts };
  });
};

export const toggleClientBankAccount = async (
  clientId: string,
  bankAccountId: string
) => {
  if (!isValidUuid(clientId) || !isValidUuid(bankAccountId)) {
    throw new AppError("Invalid client ID or bank account ID", 400);
  }

  const existing = await prisma.clientBankAccount.findFirst({
    where: { id: bankAccountId, clientId },
  });
  if (!existing) {
    throw new AppError("Bank account not found", 404);
  }

  const bankAccount = await prisma.clientBankAccount.update({
    where: { id: bankAccountId },
    data: { isActive: !existing.isActive },
  });

  const bankAccounts = await prisma.clientBankAccount.findMany({
    where: { clientId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });

  return { bankAccount, bankAccounts };
};

// =============================================================================
// Client Wallets & QR Code CRUD
// =============================================================================

export const getClientWallets = async (clientId: string) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid authenticated client ID", 400);
  }

  const client = await prisma.clientAccount.findUnique({
    where: { id: clientId },
    select: { id: true },
  });
  if (!client) {
    throw new AppError("Client not found", 404);
  }

  return prisma.clientPaymentWallet.findMany({
    where: { clientId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
};

export const addClientWallet = async (
  clientId: string,
  payload: {
    walletName?: unknown;
    walletId?: unknown;
    qrCode?: unknown;
    isDefault?: unknown;
  }
) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid authenticated client ID", 400);
  }

  const walletName =
    typeof payload.walletName === "string" ? payload.walletName.trim() : "";
  const walletId =
    typeof payload.walletId === "string" ? payload.walletId.trim() : "";

  if (!walletName || !walletId) {
    throw new AppError("Wallet name and Wallet ID / UPI ID are required", 400);
  }

  return runTransaction(async (tx) => {
    const existingCount = await tx.clientPaymentWallet.count({
      where: { clientId },
    });
    const shouldBeDefault =
      payload.isDefault === true ||
      payload.isDefault === "true" ||
      existingCount === 0;

    if (shouldBeDefault && existingCount > 0) {
      await tx.clientPaymentWallet.updateMany({
        where: { clientId },
        data: { isDefault: false },
      });
    }

    const wallet = await tx.clientPaymentWallet.create({
      data: {
        clientId,
        walletName,
        walletId,
        qrCode:
          typeof payload.qrCode === "string" && payload.qrCode.trim()
            ? payload.qrCode.trim()
            : null,
        isDefault: shouldBeDefault,
        isActive: true,
      },
    });

    const wallets = await tx.clientPaymentWallet.findMany({
      where: { clientId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { wallet, wallets };
  });
};

export const updateClientWallet = async (
  clientId: string,
  walletRecordId: string,
  payload: Record<string, unknown>
) => {
  if (!isValidUuid(clientId) || !isValidUuid(walletRecordId)) {
    throw new AppError("Invalid client ID or wallet ID format", 400);
  }

  return runTransaction(async (tx) => {
    const existing = await tx.clientPaymentWallet.findFirst({
      where: { id: walletRecordId, clientId },
    });
    if (!existing) {
      throw new AppError("Wallet not found", 404);
    }

    const makeDefault = payload.isDefault === true || payload.isDefault === "true";
    if (makeDefault) {
      await tx.clientPaymentWallet.updateMany({
        where: { clientId },
        data: { isDefault: false },
      });
    }

    const wallet = await tx.clientPaymentWallet.update({
      where: { id: walletRecordId },
      data: {
        ...(typeof payload.walletName === "string"
          ? { walletName: payload.walletName.trim() }
          : {}),
        ...(typeof payload.walletId === "string"
          ? { walletId: payload.walletId.trim() }
          : {}),
        ...(payload.qrCode !== undefined
          ? {
              qrCode:
                typeof payload.qrCode === "string" && payload.qrCode.trim()
                  ? payload.qrCode.trim()
                  : existing.qrCode,
            }
          : {}),
        ...(payload.isActive !== undefined
          ? {
              isActive:
                payload.isActive === true || payload.isActive === "true",
            }
          : {}),
        ...(makeDefault ? { isDefault: true } : {}),
      },
    });

    const wallets = await tx.clientPaymentWallet.findMany({
      where: { clientId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { wallet, wallets };
  });
};

export const deleteClientWallet = async (
  clientId: string,
  walletRecordId: string
) => {
  if (!isValidUuid(clientId) || !isValidUuid(walletRecordId)) {
    throw new AppError("Invalid client ID or wallet ID format", 400);
  }

  return runTransaction(async (tx) => {
    const existing = await tx.clientPaymentWallet.findFirst({
      where: { id: walletRecordId, clientId },
    });
    if (!existing) {
      throw new AppError("Wallet not found", 404);
    }

    await tx.clientPaymentWallet.delete({ where: { id: walletRecordId } });

    const remaining = await tx.clientPaymentWallet.findMany({
      where: { clientId },
      orderBy: [{ createdAt: "asc" }],
    });

    if (existing.isDefault && remaining.length > 0) {
      await tx.clientPaymentWallet.update({
        where: { id: remaining[0].id },
        data: { isDefault: true },
      });
    }

    return tx.clientPaymentWallet.findMany({
      where: { clientId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
  });
};

export const setDefaultClientWallet = async (
  clientId: string,
  walletRecordId: string
) => {
  if (!isValidUuid(clientId) || !isValidUuid(walletRecordId)) {
    throw new AppError("Invalid client ID or wallet ID format", 400);
  }

  return runTransaction(async (tx) => {
    const existing = await tx.clientPaymentWallet.findFirst({
      where: { id: walletRecordId, clientId },
    });
    if (!existing) {
      throw new AppError("Wallet not found", 404);
    }

    await tx.clientPaymentWallet.updateMany({
      where: { clientId },
      data: { isDefault: false },
    });

    const wallet = await tx.clientPaymentWallet.update({
      where: { id: walletRecordId },
      data: { isDefault: true },
    });

    const wallets = await tx.clientPaymentWallet.findMany({
      where: { clientId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    return { wallet, wallets };
  });
};

export const toggleClientWallet = async (
  clientId: string,
  walletRecordId: string
) => {
  if (!isValidUuid(clientId) || !isValidUuid(walletRecordId)) {
    throw new AppError("Invalid client ID or wallet ID format", 400);
  }

  const existing = await prisma.clientPaymentWallet.findFirst({
    where: { id: walletRecordId, clientId },
  });
  if (!existing) {
    throw new AppError("Wallet not found", 404);
  }

  const wallet = await prisma.clientPaymentWallet.update({
    where: { id: walletRecordId },
    data: { isActive: !existing.isActive },
  });

  const wallets = await prisma.clientPaymentWallet.findMany({
    where: { clientId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });

  return { wallet, wallets };
};

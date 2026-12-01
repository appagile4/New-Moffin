import type { PaymentMethodType } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import * as allocationService from "../services/allocation.service.js";
import * as clientAuthService from "../services/clientAuth.service.js";
import * as paymentSubmissionService from "../services/paymentSubmission.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { uploadAssetToCloudinary } from "../utils/cloudinaryUpload.js";
import { requireClientId, sendSuccess } from "../utils/controllerHelpers.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";

export const registerClient = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await clientAuthService.registerClient({
    ...body,
    ipAddress: req.ip ?? null,
  });
  sendSuccess(res, 201, "Client registered successfully", data);
});

export const loginClient = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await clientAuthService.loginClient({
    email: body.email,
    password: body.password,
    ipAddress: req.ip ?? null,
  });
  sendSuccess(res, 200, "Login successful", data);
});

export const getClientProfile = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const client = await clientAuthService.getClientProfile(clientId);
  sendSuccess(res, 200, "Client profile retrieved successfully", { client });
});

export const updateClientProfile = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const client = await clientAuthService.updateClientProfile(
    clientId,
    (req.body ?? {}) as Record<string, unknown>
  );
  sendSuccess(res, 200, "Client profile updated successfully", { client });
});

export const getClientBankAccounts = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const bankAccounts = await clientAuthService.getClientBankAccounts(clientId);
  sendSuccess(res, 200, "Client bank accounts retrieved successfully", {
    bankAccounts,
  });
});

export const addClientBankAccount = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const result = await clientAuthService.addClientBankAccount(
    clientId,
    (req.body ?? {}) as Record<string, unknown>
  );
  sendSuccess(res, 201, "Bank account added successfully", result);
});

export const updateClientBankAccount = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const result = await clientAuthService.updateClientBankAccount(
    clientId,
    String(req.params.bankAccountId),
    (req.body ?? {}) as Record<string, unknown>
  );
  sendSuccess(res, 200, "Bank account updated successfully", result);
});

export const deleteClientBankAccount = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const bankAccounts = await clientAuthService.deleteClientBankAccount(
    clientId,
    String(req.params.bankAccountId)
  );
  sendSuccess(res, 200, "Bank account deleted successfully", { bankAccounts });
});

export const setDefaultClientBankAccount = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const result = await clientAuthService.setDefaultClientBankAccount(
    clientId,
    String(req.params.bankAccountId)
  );
  sendSuccess(res, 200, "Default bank account updated successfully", result);
});

export const toggleClientBankAccount = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const result = await clientAuthService.toggleClientBankAccount(
    clientId,
    String(req.params.bankAccountId)
  );
  sendSuccess(
    res,
    200,
    `Bank account ${result.bankAccount.isActive ? "activated" : "deactivated"} successfully`,
    result
  );
});

export const getClientWallets = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const wallets = await clientAuthService.getClientWallets(clientId);
  sendSuccess(res, 200, "Client wallets retrieved successfully", { wallets });
});

export const addClientWallet = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  let qrCode = typeof body.qrCode === "string" ? body.qrCode : null;

  if (req.file?.buffer) {
    const uploaded = await uploadAssetToCloudinary(
      req.file.buffer,
      "moffin_clients/wallet_qr",
      req.file.mimetype
    );
    qrCode = uploaded.secure_url;
  }

  const result = await clientAuthService.addClientWallet(clientId, {
    ...body,
    qrCode,
  });
  sendSuccess(res, 201, "Wallet added successfully", result);
});

export const updateClientWallet = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  let qrCode = body.qrCode;

  if (req.file?.buffer) {
    const uploaded = await uploadAssetToCloudinary(
      req.file.buffer,
      "moffin_clients/wallet_qr",
      req.file.mimetype
    );
    qrCode = uploaded.secure_url;
  }

  const result = await clientAuthService.updateClientWallet(
    clientId,
    String(req.params.walletId),
    {
      ...body,
      ...(qrCode !== undefined ? { qrCode } : {}),
    }
  );
  sendSuccess(res, 200, "Wallet updated successfully", result);
});

export const deleteClientWallet = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const wallets = await clientAuthService.deleteClientWallet(
    clientId,
    String(req.params.walletId)
  );
  sendSuccess(res, 200, "Wallet deleted successfully", { wallets });
});

export const setDefaultClientWallet = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const result = await clientAuthService.setDefaultClientWallet(
    clientId,
    String(req.params.walletId)
  );
  sendSuccess(res, 200, "Default wallet updated successfully", result);
});

export const toggleClientWallet = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const result = await clientAuthService.toggleClientWallet(
    clientId,
    String(req.params.walletId)
  );
  sendSuccess(
    res,
    200,
    `Wallet ${result.wallet.isActive ? "activated" : "deactivated"} successfully`,
    result
  );
});

export const createPaymentRequest = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;

  const numAmount = Number(body.amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    throw new AppError(
      "Amount must be a valid numeric value greater than 0",
      400
    );
  }

  const normalizedMethod = String(body.paymentMethod ?? "")
    .toLowerCase()
    .trim();
  if (!["bank", "wallet", "both"].includes(normalizedMethod)) {
    throw new AppError(
      'Invalid payment method. Only "bank", "wallet", or "both" are accepted.',
      400
    );
  }

  const idempotencyKey =
    (typeof req.headers["x-idempotency-key"] === "string"
      ? req.headers["x-idempotency-key"]
      : null) ??
    (typeof body.idempotencyKey === "string" ? body.idempotencyKey : null);

  const result = await allocationService.createClientPaymentRequest({
    clientId,
    requestedAmount: numAmount,
    paymentMethod: normalizedMethod as PaymentMethodType,
    clientReference:
      typeof body.clientReference === "string" ? body.clientReference : null,
    idempotencyKey,
    ipAddress: req.ip ?? null,
  });

  if (!result.assigned && result.status === "PENDING") {
    res.status(422).json({
      success: false,
      message:
        "No eligible vendor is currently available for this payment request",
      data: { status: "PENDING" },
    });
    return;
  }

  const tx = result.transaction;
  if (!tx) {
    throw new AppError("Payment transaction could not be created", 500);
  }
  sendSuccess(res, 200, "Payment request assigned successfully", {
    transactionId: tx.transactionId,
    amount: tx.requestedAmount,
    paymentMethod: tx.paymentMethod,
    status: tx.status,
    paymentDetails: tx.paymentDetails,
    tierAtTransaction: tx.tierAtTransaction,
    commissionPercentage: tx.commissionPercentage,
    commissionAmount: tx.commissionAmount,
    transaction: tx,
  });
});

export const submitClientPaymentAuth = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;

  const result = await paymentSubmissionService.submitClientPayment({
    clientId,
    paymentRequestId: String(
      body.paymentRequestId ?? body.transactionIdInternal ?? body.id ?? ""
    ),
    amount: body.amount as number | string,
    paymentMethod:
      typeof body.paymentMethod === "string" ? body.paymentMethod : null,
    transactionId: String(body.transactionId ?? ""),
    walletId: typeof body.walletId === "string" ? body.walletId : null,
    bankId: typeof body.bankId === "string" ? body.bankId : null,
    ipAddress: req.ip ?? null,
  });

  res.status(200).json(result);
});

export const getClientBalance = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const data = await paymentSubmissionService.getClientBalanceAndHistory(
    clientId,
    req.query
  );
  sendSuccess(res, 200, "Client balance retrieved successfully", data);
});

export const getClientPaymentRequests = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const { page, limit, skip } = parsePaginationParams(
    req.query.page,
    req.query.limit,
    20,
    100
  );
  const status =
    typeof req.query.status === "string" && req.query.status !== "all"
      ? req.query.status
      : undefined;

  const where = {
    clientId,
    ...(status ? { status: status as never } : {}),
  };

  const [transactions, total] = await Promise.all([
    prisma.clientTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.clientTransaction.count({ where }),
  ]);

  sendSuccess(res, 200, "Client payment requests retrieved successfully", {
    transactions,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

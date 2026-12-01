import * as clientWithdrawalService from "../services/clientWithdrawal.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { uploadAssetToCloudinary } from "../utils/cloudinaryUpload.js";
import {
  requireAdminId,
  requireClientId,
  sendSuccess,
} from "../utils/controllerHelpers.js";

export const clientCreateWithdrawal = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;

  const result = await clientWithdrawalService.createClientWithdrawalRequest({
    clientId,
    amount: body.amount as number | string,
    destinationType: String(body.destinationType ?? ""),
    destinationDetails:
      (body.destinationDetails as Record<string, unknown> | undefined) ?? {},
    selectedAccountId:
      typeof body.selectedAccountId === "string" ? body.selectedAccountId : null,
    isManualDestination: Boolean(body.isManualDestination),
    notes: typeof body.notes === "string" ? body.notes : "",
    ipAddress: req.ip ?? null,
  });

  sendSuccess(res, 201, result.message, { withdrawal: result.withdrawal });
});

export const clientGetWithdrawals = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const result = await clientWithdrawalService.getClientWithdrawals(
    clientId,
    req.query
  );
  sendSuccess(res, 200, "Client withdrawals retrieved successfully", result);
});

export const clientGetWithdrawalById = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const withdrawal = await clientWithdrawalService.getClientWithdrawalById(
    String(req.params.id),
    clientId
  );
  sendSuccess(res, 200, "Client withdrawal details retrieved successfully", {
    withdrawal,
  });
});

export const clientApproveWithdrawal = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const result = await clientWithdrawalService.clientApproveWithdrawal(
    String(req.params.id),
    clientId,
    req.ip ?? null
  );
  sendSuccess(res, 200, result.message, result.data);
});

export const clientRejectWithdrawal = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req);
  const reason =
    typeof req.body?.rejectionReason === "string"
      ? req.body.rejectionReason
      : null;
  const result = await clientWithdrawalService.clientRejectWithdrawal(
    String(req.params.id),
    clientId,
    reason,
    req.ip ?? null
  );
  sendSuccess(res, 200, result.message, { withdrawal: result.withdrawal });
});

export const adminGetClientWithdrawals = asyncHandler(async (req, res) => {
  const result = await clientWithdrawalService.adminGetClientWithdrawals(
    req.query
  );
  sendSuccess(res, 200, "All client withdrawals retrieved successfully", result);
});

export const adminGetClientWithdrawalById = asyncHandler(async (req, res) => {
  const result =
    await clientWithdrawalService.adminGetClientWithdrawalDetails(
      String(req.params.id)
    );
  sendSuccess(
    res,
    200,
    "Client withdrawal details and transaction history retrieved successfully",
    result
  );
});

export const adminSendClientWithdrawalPayment = asyncHandler(
  async (req, res) => {
    const adminId = requireAdminId(req);
    const body = (req.body ?? {}) as Record<string, unknown>;

    let paymentProof =
      typeof body.paymentProof === "string" && body.paymentProof.trim()
        ? body.paymentProof.trim()
        : null;

    if (req.file?.buffer) {
      const uploaded = await uploadAssetToCloudinary(
        req.file.buffer,
        "moffin_clients/withdrawal_proofs",
        req.file.mimetype
      );
      paymentProof = uploaded.secure_url;
    }

    const result =
      await clientWithdrawalService.adminSendClientWithdrawalPayment({
        withdrawalId: String(req.params.id),
        adminId,
        adminCommission:
          body.adminCommission !== undefined && body.adminCommission !== ""
            ? Number(body.adminCommission)
            : undefined,
        adminCommissionPercentage:
          body.adminCommissionPercentage !== undefined &&
          body.adminCommissionPercentage !== ""
            ? Number(body.adminCommissionPercentage)
            : undefined,
        vendorCommissionDeducted:
          body.vendorCommissionDeducted !== undefined &&
          body.vendorCommissionDeducted !== ""
            ? Number(body.vendorCommissionDeducted)
            : undefined,
        transactionId: String(body.transactionId ?? ""),
        paymentProof,
        adminNotes: typeof body.adminNotes === "string" ? body.adminNotes : "",
        ipAddress: req.ip ?? null,
      });

    sendSuccess(res, 200, result.message, { withdrawal: result.withdrawal });
  }
);

export const adminGetProfitAnalytics = asyncHandler(async (req, res) => {
  const result = await clientWithdrawalService.adminGetProfitAnalytics(
    req.query
  );
  sendSuccess(
    res,
    200,
    "Admin profit analytics retrieved successfully",
    result
  );
});

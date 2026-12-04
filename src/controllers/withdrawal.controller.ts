import { uploadAssetToCloudinary } from "../utils/cloudinaryUpload.js";
import * as withdrawalService from "../services/withdrawal.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  requireAdminId,
  requireVendorId,
  sendSuccess,
} from "../utils/controllerHelpers.js";

export const vendorCreateWithdrawal = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;

  const result = await withdrawalService.createWithdrawalRequest({
    vendorId,
    amount: body.amount as number | string,
    destinationType: String(body.destinationType ?? ""),
    destinationDetails:
      (body.destinationDetails as Record<string, unknown> | undefined) ?? {},
    selectedAccountId:
      typeof body.selectedAccountId === "string"
        ? body.selectedAccountId
        : null,
    isManualDestination: Boolean(body.isManualDestination),
    notes: typeof body.notes === "string" ? body.notes : "",
    ipAddress: req.ip ?? null,
  });

  sendSuccess(res, 201, result.message, { withdrawal: result.withdrawal });
});

export const vendorGetWithdrawals = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await withdrawalService.getVendorWithdrawals(
    vendorId,
    req.query
  );

  sendSuccess(
    res,
    200,
    "Withdrawal requests retrieved successfully",
    result
  );
});

export const vendorGetWithdrawalEligibility = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const eligibility =
    await withdrawalService.getVendorWithdrawalEligibilityReport(vendorId);

  sendSuccess(res, 200, "Withdrawal eligibility retrieved successfully", {
    eligibility,
  });
});

export const vendorGetWithdrawalById = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const withdrawal = await withdrawalService.getVendorWithdrawalById(
    String(req.params.id),
    vendorId
  );

  sendSuccess(res, 200, "Withdrawal request retrieved successfully", {
    withdrawal,
  });
});

export const vendorApproveWithdrawal = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await withdrawalService.vendorApproveWithdrawal(
    String(req.params.id),
    vendorId,
    req.ip ?? null
  );

  sendSuccess(res, 200, result.message, result.data);
});

export const vendorRejectWithdrawal = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await withdrawalService.vendorRejectWithdrawal(
    String(req.params.id),
    vendorId,
    typeof req.body?.rejectionReason === "string"
      ? req.body.rejectionReason
      : null,
    req.ip ?? null
  );

  sendSuccess(res, 200, result.message, { withdrawal: result.withdrawal });
});

export const adminGetWithdrawals = asyncHandler(async (req, res) => {
  const result = await withdrawalService.adminGetWithdrawals(req.query);

  sendSuccess(res, 200, "All vendor withdrawals retrieved successfully", result);
});

export const adminGetWithdrawalById = asyncHandler(async (req, res) => {
  const withdrawal = await withdrawalService.getVendorWithdrawalById(
    String(req.params.id)
  );

  sendSuccess(res, 200, "Withdrawal request retrieved successfully", {
    withdrawal,
  });
});

export const adminSendWithdrawalPayment = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;

  let paymentProof =
    typeof body.paymentProof === "string" && body.paymentProof.trim()
      ? body.paymentProof.trim()
      : null;

  if (req.file?.buffer) {
    const uploaded = await uploadAssetToCloudinary(
      req.file.buffer,
      "moffin_vendors/withdrawal_proofs",
      req.file.mimetype
    );
    paymentProof = uploaded.secure_url;
  }

  const result = await withdrawalService.adminSendWithdrawalPayment({
    withdrawalId: String(req.params.id),
    adminId,
    transactionId: String(body.transactionId ?? ""),
    paymentProof,
    adminNotes: typeof body.adminNotes === "string" ? body.adminNotes : "",
    ipAddress: req.ip ?? null,
  });

  sendSuccess(res, 200, result.message, { withdrawal: result.withdrawal });
});

export const adminRejectWithdrawal = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await withdrawalService.adminRejectWithdrawal({
    withdrawalId: String(req.params.id),
    adminId,
    rejectionReason:
      typeof body.rejectionReason === "string" ? body.rejectionReason : "",
    ipAddress: req.ip ?? null,
  });

  sendSuccess(res, 200, result.message, { withdrawal: result.withdrawal });
});

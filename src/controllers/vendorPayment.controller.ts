import * as paymentSubmissionService from "../services/paymentSubmission.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireVendorId, sendSuccess } from "../utils/controllerHelpers.js";

const extractIp = (req: { ip?: string; headers: Record<string, unknown> }): string | null => {
  const forwarded = req.headers["x-forwarded-for"];
  return (
    req.ip ||
    (Array.isArray(forwarded)
      ? String(forwarded[0])
      : typeof forwarded === "string"
        ? forwarded
        : null)
  );
};

export const getVendorPaymentRequests = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await paymentSubmissionService.getVendorPaymentRequests(
    vendorId,
    req.query
  );

  sendSuccess(
    res,
    200,
    "Assigned payment requests retrieved successfully",
    result
  );
});

export const getVendorPaymentById = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const transaction = await paymentSubmissionService.getVendorPaymentById(
    String(req.params.paymentId),
    vendorId
  );

  sendSuccess(res, 200, "Payment request details retrieved successfully", {
    transaction,
  });
});

export const approvePayment = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await paymentSubmissionService.vendorApprovePayment(
    String(req.params.paymentId),
    vendorId,
    extractIp(req)
  );

  res.status(200).json(result);
});

export const rejectPayment = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const reason =
    typeof req.body?.reason === "string"
      ? req.body.reason
      : typeof req.body?.rejectionReason === "string"
        ? req.body.rejectionReason
        : null;

  const result = await paymentSubmissionService.vendorRejectPayment(
    String(req.params.paymentId),
    vendorId,
    reason,
    extractIp(req)
  );

  res.status(200).json(result);
});

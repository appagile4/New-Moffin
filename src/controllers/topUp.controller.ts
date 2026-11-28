import * as topUpService from "../services/topUp.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  requireAdminId,
  requireVendorId,
  sendSuccess,
} from "../utils/controllerHelpers.js";

// =============================================================================
// VENDOR TOP-UP CONTROLLERS
// =============================================================================

export const createTopUp = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const topUp = await topUpService.createTopUpRequest(vendorId, req.body ?? {});

  sendSuccess(res, 201, "Top-up request created successfully", topUp);
});

export const getVendorTopUps = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await topUpService.getVendorTopUps(vendorId, req.query);

  sendSuccess(res, 200, "Top-up requests retrieved successfully", result);
});

export const getTopUpById = asyncHandler(async (req, res) => {
  const vendorId = req.vendor?.id;
  const topUp = await topUpService.getTopUpById(
    String(req.params.id),
    vendorId
  );

  sendSuccess(res, 200, "Top-up details retrieved successfully", { topUp });
});

export const checkTransactionIdAvailability = asyncHandler(async (req, res) => {
  const result = await topUpService.checkTransactionIdAvailable(
    String(req.query.transactionId ?? "")
  );

  sendSuccess(res, 200, "Transaction ID status", result);
});

export const submitPaymentConfirmation = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await topUpService.submitPaymentConfirmation(
    vendorId,
    String(req.params.id),
    req.body ?? {},
    req.file ?? null
  );

  sendSuccess(res, 201, "Payment confirmation submitted successfully", result);
});

export const getVendorConfirmations = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await topUpService.getVendorConfirmations(vendorId, req.query);

  sendSuccess(res, 200, "Payment confirmations retrieved successfully", result);
});

export const getPaymentConfirmationById = asyncHandler(async (req, res) => {
  const vendorId = req.vendor?.id;
  const confirmation = await topUpService.getPaymentConfirmationById(
    String(req.params.id),
    vendorId
  );

  sendSuccess(
    res,
    200,
    "Payment confirmation details retrieved successfully",
    { confirmation }
  );
});

// =============================================================================
// ADMIN TOP-UP & CONFIRMATION CONTROLLERS
// =============================================================================

export const adminGetAllTopUps = asyncHandler(async (req, res) => {
  const result = await topUpService.getAllTopUpsAdmin(req.query);

  sendSuccess(res, 200, "All top-up requests retrieved successfully", result);
});

export const adminRespondTopUp = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await topUpService.adminRespondTopUp(
    String(req.params.id),
    adminId,
    {
      selectedDestinationIds:
        body.selectedDestinationIds ?? body.selectedDestinations,
      destinationAllocations:
        body.destinationAllocations ?? body.allocations,
      paymentDestinationId: body.paymentDestinationId as string | undefined,
      destinationId: body.destinationId as string | undefined,
      destinationIds: body.destinationIds,
      approvedAmount: body.approvedAmount as number | string | undefined,
      adminMessage: (body.adminMessage ??
        body.adminNotes ??
        body.notes) as string | undefined,
    }
  );

  sendSuccess(res, 200, "Top-up request response submitted", result);
});

export const adminGetAllConfirmations = asyncHandler(async (req, res) => {
  const result = await topUpService.getAllConfirmationsAdmin(req.query);

  sendSuccess(
    res,
    200,
    "All payment confirmations retrieved successfully",
    result
  );
});

export const adminApprovePayment = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const result = await topUpService.adminApprovePayment(
    String(req.params.id),
    adminId
  );

  sendSuccess(res, 200, "Payment verified and vendor balance updated", result);
});

export const adminRejectPayment = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const result = await topUpService.adminRejectPayment(
    String(req.params.id),
    adminId,
    req.body?.rejectionReason as string | undefined
  );

  sendSuccess(res, 200, "Payment confirmation rejected", result);
});

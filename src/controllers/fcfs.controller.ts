import { AppError } from "../middleware/errorHandler.js";
import * as allocationService from "../services/allocation.service.js";
import * as fcfsService from "../services/fcfs.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  requireAdminId,
  requireVendorId,
  sendSuccess,
} from "../utils/controllerHelpers.js";

export const getQueue = asyncHandler(async (req, res) => {
  const result = await fcfsService.getQueue(req.query);

  sendSuccess(res, 200, "FCFS queue retrieved successfully", result);
});

export const getVendorQueueStatus = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const status = await fcfsService.getVendorQueueStatus(vendorId);

  sendSuccess(res, 200, "Vendor FCFS status retrieved successfully", { status });
});

export const reorderQueue = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const result = await fcfsService.reorderQueue(req.body ?? {}, adminId);

  sendSuccess(res, 200, "FCFS priority reordered successfully", {
    data: result,
  });
});

export const allocateTransaction = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const forwarded = req.headers["x-forwarded-for"];
  const ipAddress =
    req.ip ||
    (Array.isArray(forwarded) ? forwarded[0] : forwarded) ||
    null;

  const requestedClientId =
    typeof body.clientId === "string" && body.clientId.trim()
      ? body.clientId.trim()
      : "";

  let resolvedClientId = requestedClientId;
  if (req.client && !req.admin) {
    if (requestedClientId && requestedClientId !== req.client.id) {
      throw new AppError(
        "Forbidden. You cannot allocate transactions on behalf of another client.",
        403
      );
    }
    resolvedClientId = req.client.id;
  }

  const result = await allocationService.allocateClientTransaction({
    clientId: resolvedClientId,
    requestedAmount: Number(body.requestedAmount),
    paymentMethod: body.paymentMethod as "bank" | "wallet" | "both" | undefined,
    clientReference:
      typeof body.clientReference === "string" ? body.clientReference : null,
    idempotencyKey:
      typeof body.idempotencyKey === "string" ? body.idempotencyKey : null,
    ipAddress,
  });

  sendSuccess(res, 200, "Client transaction allocated successfully", result);
});

export const getClientTransactions = asyncHandler(async (req, res) => {
  const result = await allocationService.getClientTransactionsAdmin(req.query);

  sendSuccess(
    res,
    200,
    "Client transactions retrieved successfully",
    result
  );
});

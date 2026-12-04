import { Router } from "express";
import { allocateTransaction } from "../controllers/fcfs.controller.js";
import { authenticateClientOrAdmin } from "../middleware/clientAuthMiddleware.js";
import { AppError } from "../middleware/errorHandler.js";
import * as paymentSubmissionService from "../services/paymentSubmission.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/controllerHelpers.js";

const router = Router();

router.use(authenticateClientOrAdmin);

router.post("/transactions/allocate", allocateTransaction);
router.post("/allocate", allocateTransaction);

// Client payment detail submission endpoint (scoped to authenticated client or admin)
router.post(
  "/payments/submit",
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const requestedClientId =
      typeof body.clientId === "string" && body.clientId.trim()
        ? body.clientId.trim()
        : "";
    let resolvedClientId = requestedClientId;
    if (req.client && !req.admin) {
      if (requestedClientId && requestedClientId !== req.client.id) {
        throw new AppError(
          "Forbidden. You cannot submit payment details for another client.",
          403
        );
      }
      resolvedClientId = req.client.id;
    }

    const result = await paymentSubmissionService.submitClientPayment({
      clientId: resolvedClientId,
      paymentRequestId: String(body.paymentRequestId ?? ""),
      amount: body.amount as number | string,
      paymentMethod:
        typeof body.paymentMethod === "string" ? body.paymentMethod : null,
      transactionId: String(body.transactionId ?? ""),
      walletId: typeof body.walletId === "string" ? body.walletId : null,
      bankId: typeof body.bankId === "string" ? body.bankId : null,
      ipAddress: req.ip ?? null,
    });

    res.status(200).json(result);
  })
);

router.get(
  "/clients/:clientId/balance",
  asyncHandler(async (req, res) => {
    const targetClientId = String(req.params.clientId ?? "").trim();
    if (req.client && !req.admin && targetClientId !== req.client.id) {
      throw new AppError(
        "Forbidden. You can only view your own balance and history.",
        403
      );
    }
    const data = await paymentSubmissionService.getClientBalanceAndHistory(
      targetClientId,
      req.query
    );
    sendSuccess(res, 200, "Client balance and history retrieved", data);
  })
);

export default router;

import { Router } from "express";
import { allocateTransaction } from "../controllers/fcfs.controller.js";
import * as paymentSubmissionService from "../services/paymentSubmission.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/controllerHelpers.js";

const router = Router();

router.post("/transactions/allocate", allocateTransaction);
router.post("/allocate", allocateTransaction);

// Client payment detail submission helper endpoint (used for full allocation-to-approval flow)
router.post(
  "/payments/submit",
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await paymentSubmissionService.submitClientPayment({
      clientId: String(body.clientId ?? ""),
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
    const data = await paymentSubmissionService.getClientBalanceAndHistory(
      String(req.params.clientId),
      req.query
    );
    sendSuccess(res, 200, "Client balance and history retrieved", data);
  })
);

export default router;

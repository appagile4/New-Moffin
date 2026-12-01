import { Router } from "express";
import * as clientAuthController from "../controllers/clientAuth.controller.js";
import * as clientWithdrawalController from "../controllers/clientWithdrawal.controller.js";
import { authenticateClient } from "../middleware/clientAuthMiddleware.js";
import { uploadOptionalWalletQr } from "../middleware/uploadMiddleware.js";

const router = Router();

// Public authentication
router.post("/register", clientAuthController.registerClient);
router.post("/login", clientAuthController.loginClient);

// Protected profile
router.get("/profile", authenticateClient, clientAuthController.getClientProfile);
router.get("/me", authenticateClient, clientAuthController.getClientProfile);
router.put("/profile", authenticateClient, clientAuthController.updateClientProfile);
router.put("/me", authenticateClient, clientAuthController.updateClientProfile);

// Client bank accounts
router.get("/bank-accounts", authenticateClient, clientAuthController.getClientBankAccounts);
router.post("/bank-accounts", authenticateClient, clientAuthController.addClientBankAccount);
router.put(
  "/bank-accounts/:bankAccountId",
  authenticateClient,
  clientAuthController.updateClientBankAccount
);
router.delete(
  "/bank-accounts/:bankAccountId",
  authenticateClient,
  clientAuthController.deleteClientBankAccount
);
router.patch(
  "/bank-accounts/:bankAccountId/default",
  authenticateClient,
  clientAuthController.setDefaultClientBankAccount
);
router.patch(
  "/bank-accounts/:bankAccountId/toggle",
  authenticateClient,
  clientAuthController.toggleClientBankAccount
);

// Client wallets & QR
router.get("/wallets", authenticateClient, clientAuthController.getClientWallets);
router.post(
  "/wallets",
  authenticateClient,
  uploadOptionalWalletQr,
  clientAuthController.addClientWallet
);
router.put(
  "/wallets/:walletId",
  authenticateClient,
  uploadOptionalWalletQr,
  clientAuthController.updateClientWallet
);
router.delete(
  "/wallets/:walletId",
  authenticateClient,
  clientAuthController.deleteClientWallet
);
router.patch(
  "/wallets/:walletId/default",
  authenticateClient,
  clientAuthController.setDefaultClientWallet
);
router.patch(
  "/wallets/:walletId/toggle",
  authenticateClient,
  clientAuthController.toggleClientWallet
);

// Balance & transactions
router.get("/balance", authenticateClient, clientAuthController.getClientBalance);
router.get("/transactions", authenticateClient, clientAuthController.getClientPaymentRequests);

// Payment requests & submission
router.post("/payment-request", authenticateClient, clientAuthController.createPaymentRequest);
router.post("/payment-requests", authenticateClient, clientAuthController.createPaymentRequest);
router.get("/payment-requests", authenticateClient, clientAuthController.getClientPaymentRequests);
router.post("/payment/submit", authenticateClient, clientAuthController.submitClientPaymentAuth);
router.post("/payment-submit", authenticateClient, clientAuthController.submitClientPaymentAuth);

// Client withdrawals
router.post("/withdrawals", authenticateClient, clientWithdrawalController.clientCreateWithdrawal);
router.get("/withdrawals", authenticateClient, clientWithdrawalController.clientGetWithdrawals);
router.get(
  "/withdrawals/:id",
  authenticateClient,
  clientWithdrawalController.clientGetWithdrawalById
);
router.post(
  "/withdrawals/:id/approve",
  authenticateClient,
  clientWithdrawalController.clientApproveWithdrawal
);
router.post(
  "/withdrawals/:id/reject",
  authenticateClient,
  clientWithdrawalController.clientRejectWithdrawal
);

export default router;

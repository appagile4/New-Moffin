import { Router } from "express";
import * as fcfsController from "../controllers/fcfs.controller.js";
import * as paymentDestinationController from "../controllers/paymentDestination.controller.js";
import * as tierController from "../controllers/tier.controller.js";
import * as topUpController from "../controllers/topUp.controller.js";
import * as vendorPaymentController from "../controllers/vendorPayment.controller.js";
import * as vendorPortalController from "../controllers/vendorPortal.controller.js";
import * as walletController from "../controllers/wallet.controller.js";
import * as withdrawalController from "../controllers/withdrawal.controller.js";
import { authenticateVendor } from "../middleware/authMiddleware.js";
import {
  uploadOptionalPaymentProof,
  uploadOptionalProfilePhoto,
  uploadOptionalVendorDocument,
  uploadOptionalWalletQr,
} from "../middleware/uploadMiddleware.js";
import { validateUuidParam } from "../middleware/vendorAdminMiddleware.js";

const router = Router();

// Public country detection
router.get("/detect-country", vendorPortalController.detectVendorCountry);

// Extended vendor profile (Auth endpoints in vendorAuth.routes.ts stay untouched)
router.get("/profile", authenticateVendor, vendorPortalController.getVendorFullProfile);
router.put(
  ["/profile", "/me"],
  authenticateVendor,
  uploadOptionalProfilePhoto,
  vendorPortalController.updateVendorProfile
);

// Vendor verification documents
router.get("/documents", authenticateVendor, vendorPortalController.getDocuments);
router.post(
  "/documents",
  authenticateVendor,
  uploadOptionalVendorDocument,
  vendorPortalController.uploadDocument
);
router.delete(
  "/documents/:documentId",
  authenticateVendor,
  validateUuidParam("documentId"),
  vendorPortalController.deleteDocument
);

// Bank accounts CRUD
router.post("/bank-accounts", authenticateVendor, vendorPortalController.addBankAccount);
router.get("/bank-accounts", authenticateVendor, vendorPortalController.getBankAccounts);
router.put(
  "/bank-accounts/:bankAccountId",
  authenticateVendor,
  validateUuidParam("bankAccountId"),
  vendorPortalController.updateBankAccount
);
router.delete(
  "/bank-accounts/:bankAccountId",
  authenticateVendor,
  validateUuidParam("bankAccountId"),
  vendorPortalController.deleteBankAccount
);
router.patch(
  "/bank-accounts/:bankAccountId/default",
  authenticateVendor,
  validateUuidParam("bankAccountId"),
  vendorPortalController.setDefaultBankAccount
);

// Wallets / UPI CRUD
router.post(
  "/wallets",
  authenticateVendor,
  uploadOptionalWalletQr,
  vendorPortalController.addWallet
);
router.get("/wallets", authenticateVendor, vendorPortalController.getWallets);
router.put(
  "/wallets/:walletSubId",
  authenticateVendor,
  validateUuidParam("walletSubId"),
  uploadOptionalWalletQr,
  vendorPortalController.updateWallet
);
router.delete(
  "/wallets/:walletSubId",
  authenticateVendor,
  validateUuidParam("walletSubId"),
  vendorPortalController.deleteWallet
);
router.patch(
  "/wallets/:walletSubId/default",
  authenticateVendor,
  validateUuidParam("walletSubId"),
  vendorPortalController.setDefaultWallet
);

// Top-up requests & payment proof confirmations
router.post("/topups", authenticateVendor, topUpController.createTopUp);
router.get("/topups", authenticateVendor, topUpController.getVendorTopUps);
router.get(
  "/topups/check-transaction-id",
  authenticateVendor,
  topUpController.checkTransactionIdAvailability
);
router.get(
  "/topups/:id",
  authenticateVendor,
  validateUuidParam("id"),
  topUpController.getTopUpById
);
router.post(
  ["/topups/:id/confirm-payment", "/topups/:id/payment-confirmation"],
  authenticateVendor,
  validateUuidParam("id"),
  uploadOptionalPaymentProof,
  topUpController.submitPaymentConfirmation
);
router.get(
  "/payment-confirmations",
  authenticateVendor,
  topUpController.getVendorConfirmations
);
router.get(
  "/payment-confirmations/:id",
  authenticateVendor,
  validateUuidParam("id"),
  topUpController.getPaymentConfirmationById
);

// Financial wallet & ledger
router.get("/wallet", authenticateVendor, walletController.getVendorWallet);
router.get(
  "/wallet/overview-stats",
  authenticateVendor,
  walletController.getVendorOverviewStats
);
router.get(
  ["/wallet/transactions", "/wallet/ledger"],
  authenticateVendor,
  walletController.getVendorTransactions
);
router.get(
  "/commission-transactions",
  authenticateVendor,
  walletController.getVendorCommissionTransactions
);

// FCFS queue status, company payment destinations & tier progression
router.get("/fcfs-status", authenticateVendor, fcfsController.getVendorQueueStatus);
router.get(
  "/payment-destinations",
  authenticateVendor,
  paymentDestinationController.getVendorDestinations
);
router.get("/tiers", authenticateVendor, tierController.getTiers);
router.get("/tier-progress", authenticateVendor, tierController.getVendorCurrentProgress);
router.get("/monthly-history", authenticateVendor, tierController.getVendorMonthlyHistory);
router.get("/tier-movements", authenticateVendor, tierController.getVendorTierMovements);

// Incoming client payment approvals & rejections
router.get(
  ["/payment-requests", "/incoming-payments"],
  authenticateVendor,
  vendorPaymentController.getVendorPaymentRequests
);
router.get(
  ["/payment/:paymentId", "/payment-requests/:paymentId"],
  authenticateVendor,
  vendorPaymentController.getVendorPaymentById
);
router.post(
  ["/payment/:paymentId/approve", "/payment-requests/:paymentId/approve"],
  authenticateVendor,
  vendorPaymentController.approvePayment
);
router.post(
  ["/payment/:paymentId/reject", "/payment-requests/:paymentId/reject"],
  authenticateVendor,
  vendorPaymentController.rejectPayment
);

// Vendor commission withdrawals
router.get(
  "/withdrawals/eligibility",
  authenticateVendor,
  withdrawalController.vendorGetWithdrawalEligibility
);
router.post("/withdrawals", authenticateVendor, withdrawalController.vendorCreateWithdrawal);
router.get("/withdrawals", authenticateVendor, withdrawalController.vendorGetWithdrawals);
router.get("/withdrawals/:id", authenticateVendor, withdrawalController.vendorGetWithdrawalById);
router.post(
  "/withdrawals/:id/approve",
  authenticateVendor,
  withdrawalController.vendorApproveWithdrawal
);
router.post(
  "/withdrawals/:id/reject",
  authenticateVendor,
  withdrawalController.vendorRejectWithdrawal
);

export default router;

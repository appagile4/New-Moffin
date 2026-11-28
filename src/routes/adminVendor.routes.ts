import { Router } from "express";
import { prisma } from "../config/database.js";
import * as fcfsController from "../controllers/fcfs.controller.js";
import * as paymentDestinationController from "../controllers/paymentDestination.controller.js";
import * as tierController from "../controllers/tier.controller.js";
import * as topUpController from "../controllers/topUp.controller.js";
import * as vendorPortalController from "../controllers/vendorPortal.controller.js";
import * as walletController from "../controllers/wallet.controller.js";
import * as withdrawalController from "../controllers/withdrawal.controller.js";
import {
  uploadOptionalPaymentProof,
  uploadOptionalWalletQr,
} from "../middleware/uploadMiddleware.js";
import {
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam,
} from "../middleware/vendorAdminMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

// Vendor management & approvals
router.get("/vendors/pending", authenticateAdmin, vendorPortalController.getPendingVendors);
router.get("/vendors", authenticateAdmin, vendorPortalController.getAllVendors);
router.get(
  "/vendors/:vendorId",
  authenticateAdmin,
  validateUuidParam("vendorId"),
  vendorPortalController.getVendorByIdAdmin
);
router.patch(
  "/vendors/:vendorId/approve",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("vendorId"),
  vendorPortalController.approveVendor
);
router.patch(
  "/vendors/:vendorId/reject",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("vendorId"),
  vendorPortalController.rejectVendor
);
router.patch(
  "/vendors/:vendorId/activate",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("vendorId"),
  vendorPortalController.activateVendor
);
router.patch(
  "/vendors/:vendorId/deactivate",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("vendorId"),
  vendorPortalController.deactivateVendor
);
router.patch(
  "/vendors/:vendorId/documents/:documentId/review",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("vendorId"),
  validateUuidParam("documentId"),
  vendorPortalController.reviewVendorDocument
);

// Top-ups & payment confirmations
router.get("/topups", authenticateAdmin, topUpController.adminGetAllTopUps);
router.post(
  "/topups/:id/respond",
  authenticateAdmin,
  validateUuidParam("id"),
  topUpController.adminRespondTopUp
);
router.get(
  "/payment-confirmations",
  authenticateAdmin,
  topUpController.adminGetAllConfirmations
);
router.post(
  ["/payment-confirmations/:id/approve", "/topups/:id/approve"],
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  topUpController.adminApprovePayment
);
router.post(
  ["/payment-confirmations/:id/reject", "/topups/:id/reject"],
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  topUpController.adminRejectPayment
);

// Company payment destinations
router.get(
  "/payment-destinations",
  authenticateAdmin,
  paymentDestinationController.getAdminDestinations
);
router.post(
  "/payment-destinations",
  authenticateAdmin,
  requireSuperAdmin,
  uploadOptionalWalletQr,
  paymentDestinationController.createDestination
);
router.post(
  "/payment-destinations/seed-catalog",
  authenticateAdmin,
  requireSuperAdmin,
  paymentDestinationController.seedCatalogDestinations
);
router.get(
  "/payment-destinations/:id",
  authenticateAdmin,
  validateUuidParam("id"),
  paymentDestinationController.getDestinationById
);
router.patch(
  "/payment-destinations/:id",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  uploadOptionalWalletQr,
  paymentDestinationController.updateDestination
);
router.patch(
  "/payment-destinations/:id/toggle",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  paymentDestinationController.toggleDestinationActive
);
router.delete(
  "/payment-destinations/:id",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  paymentDestinationController.deleteDestination
);

// Vendor wallet & ledger monitoring
router.get(
  "/vendors/:vendorId/wallet",
  authenticateAdmin,
  validateUuidParam("vendorId"),
  walletController.adminGetVendorWallet
);
router.get(
  "/vendors/:vendorId/transactions",
  authenticateAdmin,
  validateUuidParam("vendorId"),
  walletController.adminGetVendorTransactions
);

// FCFS priority queue & allocated client transactions
router.get("/fcfs/vendors", authenticateAdmin, fcfsController.getQueue);
router.patch(
  "/fcfs/reorder",
  authenticateAdmin,
  requireSuperAdmin,
  fcfsController.reorderQueue
);
router.get(
  "/fcfs/transactions",
  authenticateAdmin,
  fcfsController.getClientTransactions
);

// Tiers & monthly progression
router.get("/tiers/analytics", authenticateAdmin, tierController.getAdminTierAnalytics);
router.post(
  "/tiers/run-monthly-reset",
  authenticateAdmin,
  requireSuperAdmin,
  tierController.handleRunMonthlyReset
);
router.get("/tiers", authenticateAdmin, tierController.getTiers);
router.post(
  "/tiers",
  authenticateAdmin,
  requireSuperAdmin,
  tierController.createTier
);
router.get(
  "/tiers/:id",
  authenticateAdmin,
  validateUuidParam("id"),
  tierController.getTierById
);
router.patch(
  "/tiers/:id",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  tierController.updateTier
);
router.delete(
  "/tiers/:id",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  tierController.deleteTier
);

// Vendor-specific tier progress & manual commission overrides
router.get(
  "/vendors/:vendorId/tier-progress",
  authenticateAdmin,
  validateUuidParam("vendorId"),
  tierController.getVendorCurrentProgress
);
router.get(
  "/vendors/:vendorId/monthly-history",
  authenticateAdmin,
  validateUuidParam("vendorId"),
  tierController.getVendorMonthlyHistory
);
router.get(
  "/vendors/:vendorId/tier-movements",
  authenticateAdmin,
  validateUuidParam("vendorId"),
  tierController.getVendorTierMovements
);
router.post(
  "/vendors/:vendorId/manual-commission",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("vendorId"),
  tierController.handleSetManualCommission
);
router.delete(
  "/vendors/:vendorId/manual-commission",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("vendorId"),
  tierController.handleRemoveManualCommission
);

// Vendor commission withdrawals management
router.get("/withdrawals", authenticateAdmin, withdrawalController.adminGetWithdrawals);
router.get(
  "/withdrawals/:id",
  authenticateAdmin,
  withdrawalController.adminGetWithdrawalById
);
router.post(
  "/withdrawals/:id/send-payment",
  authenticateAdmin,
  requireSuperAdmin,
  uploadOptionalPaymentProof,
  withdrawalController.adminSendWithdrawalPayment
);

// Audit logs
router.get(
  "/audit-logs",
  authenticateAdmin,
  asyncHandler(async (_req, res) => {
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
    });
    res.status(200).json({
      success: true,
      count: logs.length,
      data: { logs },
    });
  })
);

export default router;

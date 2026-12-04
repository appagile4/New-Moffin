import { Router } from "express";
import rateLimit from "express-rate-limit";
import { prisma } from "../config/database.js";
import * as adminAuthController from "../controllers/adminAuth.controller.js";
import * as adminClientController from "../controllers/adminClient.controller.js";
import * as clientWithdrawalController from "../controllers/clientWithdrawal.controller.js";
import * as fcfsController from "../controllers/fcfs.controller.js";
import * as notificationController from "../controllers/notification.controller.js";
import * as paymentDestinationController from "../controllers/paymentDestination.controller.js";
import * as tierController from "../controllers/tier.controller.js";
import * as topUpController from "../controllers/topUp.controller.js";
import * as vendorPortalController from "../controllers/vendorPortal.controller.js";
import * as walletController from "../controllers/wallet.controller.js";
import * as websiteCmsController from "../controllers/websiteCms.controller.js";
import * as withdrawalController from "../controllers/withdrawal.controller.js";
import {
  uploadAppBuildChunk,
  uploadAppBuildFile,
  uploadOptionalNotificationImage,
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

const adminAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts. Please wait before retrying.",
  },
});

// SuperAdmin Authentication (Supabase Auth email/password + PG SuperAdmin check; no self-registration)
router.post("/login", adminAuthLimiter, adminAuthController.adminLogin);
router.post("/refresh", adminAuthController.adminRefresh);
router.post("/logout", adminAuthController.adminLogout);
router.get(
  "/me",
  authenticateAdmin,
  requireSuperAdmin,
  adminAuthController.getAdminProfile
);
router.get(
  "/dashboard-summary",
  authenticateAdmin,
  requireSuperAdmin,
  adminAuthController.getDashboardSummary
);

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
  "/vendors/:vendorId/withdrawal-eligibility",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("vendorId"),
  vendorPortalController.setVendorWithdrawalEligibility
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
router.post(
  "/withdrawals/:id/reject",
  authenticateAdmin,
  requireSuperAdmin,
  withdrawalController.adminRejectWithdrawal
);

// Client management & analytics
router.get("/clients/stats", authenticateAdmin, adminClientController.getAdminClientStats);
router.get("/clients", authenticateAdmin, adminClientController.getAdminClients);
router.get(
  ["/clients/transactions", "/client-transactions"],
  authenticateAdmin,
  adminClientController.getAllClientTransactionsAdmin
);
router.get(
  "/clients/:clientId",
  authenticateAdmin,
  validateUuidParam("clientId"),
  adminClientController.getAdminClientById
);
router.patch(
  "/clients/:clientId/status",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("clientId"),
  adminClientController.updateAdminClientStatus
);

// Legacy client payments read-only inspection
router.get(
  "/legacy-payments",
  authenticateAdmin,
  asyncHandler(async (_req, res) => {
    const payments = await prisma.legacyClientPayment.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        client: { select: { id: true, firstName: true, lastName: true, email: true } },
        vendor: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });
    res.status(200).json({
      success: true,
      message: "Legacy client payments retrieved successfully",
      data: { payments, count: payments.length },
    });
  })
);

// Client withdrawals & payout management
router.get(
  "/client-withdrawals",
  authenticateAdmin,
  clientWithdrawalController.adminGetClientWithdrawals
);
router.get(
  "/client-withdrawals/:id",
  authenticateAdmin,
  clientWithdrawalController.adminGetClientWithdrawalById
);
router.post(
  "/client-withdrawals/:id/send-payment",
  authenticateAdmin,
  requireSuperAdmin,
  uploadOptionalPaymentProof,
  clientWithdrawalController.adminSendClientWithdrawalPayment
);

// Admin profit & commission analytics
router.get(
  "/profits",
  authenticateAdmin,
  clientWithdrawalController.adminGetProfitAnalytics
);

// Enriched audit logs
router.get("/audit-logs", authenticateAdmin, adminClientController.getAuditLogs);

// Website CMS, Inquiry Lead Management, Social Links, Blogger Accounts & Reviews
router.get(
  "/website/overview",
  authenticateAdmin,
  requireSuperAdmin,
  websiteCmsController.adminGetOverview
);
router.patch(
  "/website/inquiries/:inquiryId",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("inquiryId"),
  websiteCmsController.adminUpdateInquiry
);
router.delete(
  "/website/inquiries/:inquiryId",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("inquiryId"),
  websiteCmsController.adminDeleteInquiry
);
router.put(
  "/website/settings",
  authenticateAdmin,
  requireSuperAdmin,
  websiteCmsController.adminUpdateSettings
);
router.post(
  "/website/app-build",
  authenticateAdmin,
  requireSuperAdmin,
  uploadAppBuildFile,
  websiteCmsController.adminUploadAppBuild
);
router.post(
  "/website/app-build/init",
  authenticateAdmin,
  requireSuperAdmin,
  websiteCmsController.adminInitChunkedAppBuild
);
router.post(
  "/website/app-build/chunk/:uploadId",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("uploadId"),
  uploadAppBuildChunk,
  websiteCmsController.adminUploadAppBuildChunk
);
router.post(
  "/website/app-build/complete/:uploadId",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("uploadId"),
  websiteCmsController.adminCompleteChunkedAppBuild
);
router.delete(
  "/website/app-build/chunk/:uploadId",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("uploadId"),
  websiteCmsController.adminAbortChunkedAppBuild
);
router.delete(
  "/website/app-build",
  authenticateAdmin,
  requireSuperAdmin,
  websiteCmsController.adminDeleteAppBuild
);
router.post(
  "/website/bloggers",
  authenticateAdmin,
  requireSuperAdmin,
  websiteCmsController.adminCreateBlogger
);
router.patch(
  "/website/bloggers/:bloggerId/status",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("bloggerId"),
  websiteCmsController.adminToggleBloggerStatus
);
router.patch(
  "/website/bloggers/:bloggerId/password",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("bloggerId"),
  websiteCmsController.adminResetBloggerPassword
);
router.patch(
  "/website/reviews/:reviewId",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("reviewId"),
  websiteCmsController.adminModerateReview
);
router.delete(
  "/website/reviews/:reviewId",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("reviewId"),
  websiteCmsController.adminDeleteReview
);

// Super Admin Broadcast Notifications & Push Analytics
router.get(
  "/notifications/recipients",
  authenticateAdmin,
  requireSuperAdmin,
  notificationController.adminGetBroadcastRecipients
);
router.get(
  "/notifications/broadcasts",
  authenticateAdmin,
  requireSuperAdmin,
  notificationController.adminGetBroadcasts
);
router.get(
  "/notifications/broadcasts/:id",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  notificationController.adminGetBroadcastById
);
router.post(
  "/notifications/broadcasts",
  authenticateAdmin,
  requireSuperAdmin,
  notificationController.adminBroadcastNotification
);
router.post(
  "/notifications/broadcasts/:id/cancel",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  notificationController.adminCancelBroadcast
);
router.post(
  "/notifications/broadcasts/:id/retry",
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam("id"),
  notificationController.adminRetryBroadcast
);
router.post(
  "/notifications/upload-image",
  authenticateAdmin,
  requireSuperAdmin,
  uploadOptionalNotificationImage,
  notificationController.adminUploadNotificationImage
);
router.post(
  "/notifications/check-receipts",
  authenticateAdmin,
  requireSuperAdmin,
  notificationController.adminTriggerReceiptCheck
);

export default router;

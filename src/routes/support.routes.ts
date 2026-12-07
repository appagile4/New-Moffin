import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as supportController from "../controllers/support.controller.js";
import {
  authenticateSupportActor,
  authenticateSupportStaff,
  authenticateSupportUserOrAgent,
  requireAnyPermission,
  requirePermission,
} from "../middleware/supportAuthMiddleware.js";
import { uploadSupportAttachments } from "../middleware/uploadMiddleware.js";
import { validateUuidParam } from "../middleware/vendorAdminMiddleware.js";

const router = Router();

const supportAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many support login attempts. Please try again later.",
  },
});

// Support Staff Authentication & Self-Profile
router.post("/auth/login", supportAuthLimiter, supportController.supportLogin);
router.post("/auth/verify-mfa", supportAuthLimiter, supportController.supportVerifyMfa);
router.post("/auth/logout", supportController.supportLogout);
router.get("/auth/me", authenticateSupportStaff, supportController.supportMe);
router.patch(
  "/auth/presence",
  authenticateSupportStaff,
  supportController.supportUpdatePresence
);
router.patch(
  "/auth/password",
  authenticateSupportStaff,
  supportController.supportUpdatePassword
);

// Support Staff & Admin Dashboard Summary + Operational Lookups
router.get("/dashboard", authenticateSupportActor, supportController.getSupportDashboard);
router.get(
  "/staff/assignable",
  authenticateSupportActor,
  requireAnyPermission(
    "tickets.assign",
    "customer.assign_tickets",
    "tickets.view_all",
    "tickets.escalate"
  ),
  supportController.listAssignableSupportStaff
);
router.get(
  "/activity-logs",
  authenticateSupportActor,
  requireAnyPermission(
    "admin.view_audit_logs",
    "vendor.view_activity_logs",
    "financial.view_approval_history",
    "financial.view_transfers"
  ),
  supportController.listSupportActivityLogs
);

// Requester financial reference selector (orders, top-ups, withdrawals)
router.get(
  "/my-financial-references",
  authenticateSupportUserOrAgent,
  supportController.listRequesterFinancialReferences
);

// Notifications (Staff, Admin, Customer, Vendor)
router.get(
  "/notifications",
  authenticateSupportUserOrAgent,
  supportController.listMySupportNotifications
);
router.patch(
  "/notifications/read-all",
  authenticateSupportUserOrAgent,
  supportController.markAllSupportNotificationsRead
);
router.patch(
  "/notifications/:id/read",
  authenticateSupportUserOrAgent,
  validateUuidParam("id"),
  supportController.markSupportNotificationRead
);

// Tickets & Complaints
router.post(
  "/tickets",
  authenticateSupportUserOrAgent,
  uploadSupportAttachments,
  supportController.createSupportTicket
);
router.get(
  "/tickets",
  authenticateSupportUserOrAgent,
  supportController.listSupportTickets
);
router.get(
  "/tickets/:id",
  authenticateSupportUserOrAgent,
  supportController.getSupportTicketDetail
);
router.patch(
  "/tickets/:id",
  authenticateSupportActor,
  supportController.updateSupportTicket
);
router.post(
  "/tickets/:id/assign",
  authenticateSupportActor,
  supportController.assignSupportTicket
);
router.post(
  "/tickets/:id/escalate",
  authenticateSupportActor,
  supportController.escalateSupportTicket
);
router.post(
  "/tickets/:id/reply",
  authenticateSupportUserOrAgent,
  uploadSupportAttachments,
  supportController.replySupportTicket
);
router.post(
  "/tickets/:id/internal-note",
  authenticateSupportActor,
  requirePermission("tickets.add_internal_notes"),
  supportController.addInternalNoteToTicket
);
router.post(
  "/tickets/:id/resolve",
  authenticateSupportActor,
  supportController.resolveSupportTicket
);
router.post(
  "/tickets/:id/rate",
  authenticateSupportUserOrAgent,
  supportController.rateSupportTicket
);

// Real-Time Conversations & Messages
router.get(
  "/conversations",
  authenticateSupportUserOrAgent,
  supportController.listSupportConversations
);
router.post(
  "/conversations/start",
  authenticateSupportUserOrAgent,
  supportController.startSupportConversation
);
router.get(
  "/conversations/:conversationId/messages",
  authenticateSupportUserOrAgent,
  validateUuidParam("conversationId"),
  supportController.getSupportConversationDetail
);
router.post(
  "/conversations/:conversationId/messages",
  authenticateSupportUserOrAgent,
  validateUuidParam("conversationId"),
  uploadSupportAttachments,
  supportController.sendConversationMessage
);
router.post(
  "/conversations/:conversationId/delivered",
  authenticateSupportUserOrAgent,
  validateUuidParam("conversationId"),
  supportController.markConversationDelivered
);
router.post(
  "/conversations/:conversationId/read",
  authenticateSupportUserOrAgent,
  validateUuidParam("conversationId"),
  supportController.markConversationReadHandler
);
router.patch(
  "/conversations/:conversationId/assign",
  authenticateSupportActor,
  validateUuidParam("conversationId"),
  requirePermission("tickets.assign"),
  supportController.assignSupportConversation
);
router.patch(
  "/conversations/:conversationId/close",
  authenticateSupportActor,
  validateUuidParam("conversationId"),
  supportController.closeSupportConversation
);
router.patch(
  "/conversations/:conversationId/reopen",
  authenticateSupportActor,
  validateUuidParam("conversationId"),
  supportController.reopenSupportConversation
);

// Protected Attachments (RBAC-checked + logged + short-lived signed URL)
router.get(
  "/attachments/:attachmentId/access",
  authenticateSupportUserOrAgent,
  validateUuidParam("attachmentId"),
  supportController.accessSupportAttachment
);

// Customer Support Profiles
router.get(
  "/customers",
  authenticateSupportActor,
  requirePermission("customer.view_profile"),
  supportController.listSupportCustomers
);
router.get(
  "/customers/:clientId",
  authenticateSupportActor,
  validateUuidParam("clientId"),
  requirePermission("customer.view_profile"),
  supportController.getSupportCustomerDetail
);

// Vendor Support Profiles, Activity Logs & Financial History
router.get(
  "/vendors",
  authenticateSupportActor,
  requireAnyPermission("vendor.view_profile", "vendor.view_complaints"),
  supportController.listSupportVendors
);
router.get(
  "/vendors/:vendorId",
  authenticateSupportActor,
  validateUuidParam("vendorId"),
  requirePermission("vendor.view_profile"),
  supportController.getSupportVendorDetail
);
router.get(
  "/vendors/:vendorId/financial-history",
  authenticateSupportActor,
  validateUuidParam("vendorId"),
  requireAnyPermission("vendor.view_transactions", "financial.view_requests"),
  supportController.getVendorFinancialHistory
);
router.get(
  "/vendors/:vendorId/activity",
  authenticateSupportActor,
  validateUuidParam("vendorId"),
  requireAnyPermission("vendor.view_activity_logs", "vendor.view_profile"),
  supportController.getVendorActivityTimeline
);

// Financial Disputes, Verification, Payment Execution & Reconciliation
router.get(
  "/financial/requests",
  authenticateSupportActor,
  requireAnyPermission("financial.view_requests", "vendor.view_transactions"),
  supportController.listFinancialRequestsHandler
);
router.get(
  "/financial/requests/:id",
  authenticateSupportActor,
  requireAnyPermission("financial.view_requests", "vendor.view_transactions"),
  supportController.getFinancialRequestDetailHandler
);
router.post(
  "/financial/requests/:id/review",
  authenticateSupportActor,
  requirePermission("financial.review_requests"),
  supportController.reviewFinancialRequestHandler
);
router.post(
  "/financial/requests/:id/execute",
  authenticateSupportActor,
  requirePermission("financial.execute_payments"),
  supportController.executeFinancialPaymentHandler
);
router.post(
  "/financial/requests/:id/confirm-receipt",
  authenticateSupportUserOrAgent,
  supportController.confirmFinancialReceiptHandler
);
router.post(
  "/financial/requests/:id/reconcile",
  authenticateSupportActor,
  requirePermission("financial.reconcile_payments"),
  supportController.reconcileFinancialPaymentHandler
);

// Analytics & CSV Reports
router.get(
  "/analytics",
  authenticateSupportActor,
  requirePermission("admin.view_analytics"),
  supportController.getSupportAnalyticsHandler
);
router.get(
  "/analytics/export",
  authenticateSupportActor,
  requirePermission("admin.export_reports"),
  supportController.exportSupportAnalyticsCsvHandler
);

export default router;

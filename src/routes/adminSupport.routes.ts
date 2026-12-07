import { Router } from "express";
import * as supportAdminController from "../controllers/supportAdmin.controller.js";
import {
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam,
} from "../middleware/vendorAdminMiddleware.js";

const router = Router();

// Strictly SuperAdmin-protected Control Center & Staff RBAC management
router.use(authenticateAdmin, requireSuperAdmin);

router.get("/overview", supportAdminController.getAdminSupportOverview);
router.get("/rbac-catalog", supportAdminController.getAdminRbacCatalog);

router.get("/staff", supportAdminController.adminListSupportStaff);
router.post("/staff", supportAdminController.adminCreateSupportStaff);
router.get(
  "/staff/:staffId",
  validateUuidParam("staffId"),
  supportAdminController.adminGetSupportStaffDetail
);
router.patch(
  "/staff/:staffId",
  validateUuidParam("staffId"),
  supportAdminController.adminUpdateSupportStaff
);
router.put(
  "/staff/:staffId/permissions",
  validateUuidParam("staffId"),
  supportAdminController.adminUpdateSupportStaffPermissions
);
router.patch(
  "/staff/:staffId/status",
  validateUuidParam("staffId"),
  supportAdminController.adminUpdateSupportStaffStatus
);
router.post(
  "/staff/:staffId/reset-password",
  validateUuidParam("staffId"),
  supportAdminController.adminResetSupportStaffPassword
);

router.get("/settings", supportAdminController.adminGetSupportSettings);
router.patch("/settings", supportAdminController.adminUpdateSupportSettings);

export default router;

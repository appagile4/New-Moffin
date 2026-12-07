import * as supportStaffAdminService from "../services/supportStaffAdmin.service.js";
import * as supportTicketService from "../services/supportTicket.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAdminId, sendSuccess } from "../utils/controllerHelpers.js";

export const getAdminSupportOverview = asyncHandler(async (_req, res) => {
  const data = await supportTicketService.getAdminSupportControlOverview();
  sendSuccess(res, 200, "Admin support control center overview retrieved", data);
});

export const getAdminRbacCatalog = asyncHandler(async (_req, res) => {
  const data = await supportStaffAdminService.getRbacCatalog();
  sendSuccess(res, 200, "Support RBAC catalog retrieved", data);
});

export const adminListSupportStaff = asyncHandler(async (req, res) => {
  const data = await supportStaffAdminService.listSupportStaff({
    page: req.query.page,
    limit: req.query.limit,
    search: req.query.search,
    departmentId: req.query.departmentId,
    status: req.query.status,
  });
  sendSuccess(res, 200, "Support staff list retrieved", data);
});

export const adminCreateSupportStaff = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const data = await supportStaffAdminService.createSupportStaff(
    adminId,
    (req.body ?? {}) as Record<string, unknown>,
    req.ip ?? null
  );
  sendSuccess(res, 201, "Support staff member created successfully", data);
});

export const adminGetSupportStaffDetail = asyncHandler(async (req, res) => {
  const data = await supportStaffAdminService.getSupportStaffDetail(
    String(req.params.staffId ?? "").trim()
  );
  sendSuccess(res, 200, "Support staff details retrieved", data);
});

export const adminUpdateSupportStaff = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const data = await supportStaffAdminService.updateSupportStaff(
    String(req.params.staffId ?? "").trim(),
    adminId,
    (req.body ?? {}) as Record<string, unknown>,
    req.ip ?? null
  );
  sendSuccess(res, 200, "Support staff member updated successfully", data);
});

export const adminUpdateSupportStaffPermissions = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await supportStaffAdminService.updateSupportStaffPermissions(
    String(req.params.staffId ?? "").trim(),
    adminId,
    {
      roleId: body.roleId,
      grantKeys: body.grantKeys,
      revokeKeys: body.revokeKeys,
    },
    req.ip ?? null
  );
  sendSuccess(res, 200, "Support staff permissions updated", data);
});

export const adminUpdateSupportStaffStatus = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await supportStaffAdminService.updateSupportStaffStatus(
    String(req.params.staffId ?? "").trim(),
    adminId,
    { status: body.status, reason: body.reason },
    req.ip ?? null
  );
  sendSuccess(res, 200, "Support staff status updated", data);
});

export const adminResetSupportStaffPassword = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await supportStaffAdminService.resetSupportStaffPassword(
    String(req.params.staffId ?? "").trim(),
    adminId,
    body.newPassword ?? body.password,
    req.ip ?? null
  );
  sendSuccess(res, 200, "Support staff password reset successfully", data);
});

export const adminGetSupportSettings = asyncHandler(async (_req, res) => {
  const data = await supportStaffAdminService.getSupportSettings();
  sendSuccess(res, 200, "Support settings retrieved", data);
});

export const adminUpdateSupportSettings = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const data = await supportStaffAdminService.updateSupportSettings(
    adminId,
    (req.body ?? {}) as Record<string, unknown>,
    req.ip ?? null
  );
  sendSuccess(res, 200, "Support settings updated", data);
});

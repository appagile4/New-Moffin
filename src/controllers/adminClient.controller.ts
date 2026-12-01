import * as adminClientService from "../services/adminClient.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAdminId, sendSuccess } from "../utils/controllerHelpers.js";

export const getAdminClientStats = asyncHandler(async (_req, res) => {
  const data = await adminClientService.getAdminClientStats();
  sendSuccess(res, 200, "Client statistics retrieved successfully", data);
});

export const getAdminClients = asyncHandler(async (req, res) => {
  const data = await adminClientService.getAdminClients(req.query);
  sendSuccess(res, 200, "Clients retrieved successfully", data);
});

export const getAdminClientById = asyncHandler(async (req, res) => {
  const data = await adminClientService.getAdminClientById(
    String(req.params.clientId)
  );
  sendSuccess(res, 200, "Client details retrieved successfully", data);
});

export const updateAdminClientStatus = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const role = req.admin?.role ?? "super_admin";
  const result = await adminClientService.updateAdminClientStatus(
    String(req.params.clientId),
    (req.body ?? {}) as Record<string, unknown>,
    adminId,
    role
  );
  sendSuccess(res, 200, result.message, { client: result.client });
});

export const getAllClientTransactionsAdmin = asyncHandler(async (req, res) => {
  const data = await adminClientService.getAllClientTransactionsAdmin(
    req.query
  );
  sendSuccess(res, 200, "All client transactions retrieved successfully", data);
});

export const getAuditLogs = asyncHandler(async (req, res) => {
  const data = await adminClientService.getEnrichedAuditLogs(req.query);
  res.status(200).json({
    success: true,
    count: data.count,
    data,
  });
});

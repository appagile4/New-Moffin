import { prisma } from "../config/database.js";
import { runMonthlyResetJob } from "../jobs/monthlyTierReset.job.js";
import * as tierService from "../services/tier.service.js";
import {
  getAdminMonthlyAnalytics,
  getVendorProgressSummary,
  removeManualCommission,
  setManualCommission,
} from "../services/tierCalculation.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  requireAdminId,
  sendSuccess,
} from "../utils/controllerHelpers.js";

export const getTiers = asyncHandler(async (req, res) => {
  const filter: { isActive?: boolean; divisionGroup?: string } = {};
  if (req.vendor) {
    filter.isActive = true;
  } else if (req.query.isActive !== undefined) {
    filter.isActive =
      req.query.isActive === "true" ||
      (req.query.isActive as unknown) === true;
  }
  if (typeof req.query.divisionGroup === "string" && req.query.divisionGroup.trim()) {
    filter.divisionGroup = req.query.divisionGroup.trim();
  }

  const tiers = await tierService.getAllTiers(filter);
  sendSuccess(res, 200, "Vendor tiers retrieved successfully", { tiers });
});

export const getTierById = asyncHandler(async (req, res) => {
  const tier = await tierService.getTierById(String(req.params.id));
  sendSuccess(res, 200, "Vendor tier retrieved successfully", { tier });
});

export const createTier = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const tier = await tierService.createTier(
    (req.body ?? {}) as tierService.TierInputPayload,
    adminId
  );

  sendSuccess(res, 201, "Vendor tier created successfully", { tier });
});

export const updateTier = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const tier = await tierService.updateTier(
    String(req.params.id),
    (req.body ?? {}) as tierService.TierInputPayload,
    adminId
  );

  sendSuccess(res, 200, "Vendor tier updated successfully", { tier });
});

export const deleteTier = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const result = await tierService.deleteTier(String(req.params.id), adminId);

  sendSuccess(res, 200, result.message);
});

export const getVendorCurrentProgress = asyncHandler(async (req, res) => {
  const vendorId =
    (typeof req.params.vendorId === "string" && req.params.vendorId) ||
    req.vendor?.id;
  if (!vendorId) {
    res.status(400).json({ success: false, message: "Vendor ID is required" });
    return;
  }

  const progress = await getVendorProgressSummary(vendorId);
  sendSuccess(res, 200, "Current tier progress retrieved successfully", {
    progress,
    ...progress,
  });
});

export const getVendorMonthlyHistory = asyncHandler(async (req, res) => {
  const vendorId =
    (typeof req.params.vendorId === "string" && req.params.vendorId) ||
    req.vendor?.id;
  if (!vendorId) {
    res.status(400).json({ success: false, message: "Vendor ID is required" });
    return;
  }

  const history = await prisma.vendorMonthlyTier.findMany({
    where: { vendorId },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });

  sendSuccess(res, 200, "Monthly tier history retrieved successfully", {
    history,
  });
});

export const getVendorTierMovements = asyncHandler(async (req, res) => {
  const vendorId =
    (typeof req.params.vendorId === "string" && req.params.vendorId) ||
    req.vendor?.id;
  if (!vendorId) {
    res.status(400).json({ success: false, message: "Vendor ID is required" });
    return;
  }

  const movements = await prisma.tierMovementLog.findMany({
    where: { vendorId },
    orderBy: { changedAt: "desc" },
    take: 50,
  });

  sendSuccess(res, 200, "Tier movement logs retrieved successfully", {
    movements,
  });
});

export const handleSetManualCommission = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const record = await setManualCommission(
    String(req.params.vendorId),
    {
      commissionRate:
        body.commissionRate !== undefined
          ? Number(body.commissionRate)
          : undefined,
      rate: body.rate !== undefined ? Number(body.rate) : undefined,
      manualCommissionRate:
        body.manualCommissionRate !== undefined
          ? Number(body.manualCommissionRate)
          : undefined,
      reason: typeof body.reason === "string" ? body.reason : undefined,
    },
    adminId
  );

  sendSuccess(
    res,
    200,
    "Manual commission override assigned successfully",
    record
  );
});

export const handleRemoveManualCommission = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const record = await removeManualCommission(
    String(req.params.vendorId),
    adminId
  );

  sendSuccess(
    res,
    200,
    "Manual commission override removed. Auto tier commission restored.",
    record
  );
});

export const getAdminTierAnalytics = asyncHandler(async (req, res) => {
  const year =
    req.query.year !== undefined ? Number(req.query.year) : undefined;
  const month =
    req.query.month !== undefined ? Number(req.query.month) : undefined;

  const analytics = await getAdminMonthlyAnalytics(
    Number.isFinite(year) ? year : undefined,
    Number.isFinite(month) ? month : undefined
  );

  sendSuccess(res, 200, "Monthly tier analytics retrieved successfully", {
    analytics,
  });
});

export const handleRunMonthlyReset = asyncHandler(async (req, res) => {
  const year =
    req.body?.year !== undefined ? Number(req.body.year) : null;
  const month =
    req.body?.month !== undefined ? Number(req.body.month) : null;

  const result = await runMonthlyResetJob(
    year !== null && Number.isFinite(year) ? year : null,
    month !== null && Number.isFinite(month) ? month : null
  );

  sendSuccess(
    res,
    200,
    "Monthly cycle finalization completed successfully",
    result
  );
});

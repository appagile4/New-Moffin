import * as walletService from "../services/wallet.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireVendorId, sendSuccess } from "../utils/controllerHelpers.js";

export const getVendorWallet = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const wallet = await walletService.getWalletBalance(vendorId);

  sendSuccess(res, 200, "Vendor wallet retrieved successfully", { wallet });
});

export const getVendorTransactions = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await walletService.getWalletTransactions(vendorId, req.query);

  sendSuccess(
    res,
    200,
    "Wallet ledger transactions retrieved successfully",
    result
  );
});

export const getVendorCommissionTransactions = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await walletService.getVendorCommissionTransactions(
    vendorId,
    req.query
  );

  sendSuccess(
    res,
    200,
    "Commission transactions retrieved successfully",
    result
  );
});

export const getVendorOverviewStats = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const timeframe =
    typeof req.query.timeframe === "string" ? req.query.timeframe : "month";
  const stats = await walletService.getVendorOverviewStats(vendorId, timeframe);

  sendSuccess(res, 200, "Vendor overview statistics retrieved successfully", {
    stats,
  });
});

export const adminGetVendorWallet = asyncHandler(async (req, res) => {
  const wallet = await walletService.getWalletBalance(
    String(req.params.vendorId)
  );

  sendSuccess(res, 200, "Vendor wallet retrieved successfully", { wallet });
});

export const adminGetVendorTransactions = asyncHandler(async (req, res) => {
  const result = await walletService.getWalletTransactions(
    String(req.params.vendorId),
    req.query
  );

  sendSuccess(
    res,
    200,
    "Vendor ledger transactions retrieved successfully",
    result
  );
});

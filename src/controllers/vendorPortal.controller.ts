import { detectCountryFromRequest } from "../services/geoLocation.service.js";
import * as vendorProfileService from "../services/vendorProfile.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  requireAdminId,
  requireVendorId,
  sendSuccess,
} from "../utils/controllerHelpers.js";

// =============================================================================
// GEO COUNTRY DETECTION
// =============================================================================

export const detectVendorCountry = asyncHandler(async (req, res) => {
  const result = await detectCountryFromRequest(req, {
    lat: req.query.lat as string | undefined,
    lon: (req.query.lon ?? req.query.lng) as string | undefined,
    timezone: req.query.timezone as string | undefined,
  });

  sendSuccess(res, 200, "Country detected successfully", {
    country: result.country,
    detectionMethod: result.detectionMethod,
    ip: result.ip,
    timezone: result.timezone,
    city: result.city ?? null,
    region: result.region ?? null,
  });
});

// =============================================================================
// VENDOR PROFILE (NON-AUTH UPDATES & FULL PROFILE READ)
// =============================================================================

export const getVendorFullProfile = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const vendor = await vendorProfileService.getVendorProfileWithRelations(
    vendorId
  );

  sendSuccess(res, 200, "Vendor profile retrieved successfully", { vendor });
});

export const updateVendorProfile = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const vendor = await vendorProfileService.updateVendorProfileDetails(
    vendorId,
    req.body ?? {},
    req.file ?? null
  );

  sendSuccess(res, 200, "Vendor profile updated successfully", { vendor });
});

// =============================================================================
// BANK ACCOUNTS CRUD
// =============================================================================

export const addBankAccount = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await vendorProfileService.addVendorBankAccount(
    vendorId,
    req.body ?? {}
  );

  sendSuccess(res, 201, "Bank account added successfully", result);
});

export const getBankAccounts = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const bankAccounts = await vendorProfileService.getVendorBankAccounts(
    vendorId
  );

  sendSuccess(res, 200, "Bank accounts retrieved successfully", {
    bankAccounts,
  });
});

export const updateBankAccount = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await vendorProfileService.updateVendorBankAccount(
    vendorId,
    String(req.params.bankAccountId),
    req.body ?? {}
  );

  sendSuccess(res, 200, "Bank account updated successfully", result);
});

export const deleteBankAccount = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await vendorProfileService.deleteVendorBankAccount(
    vendorId,
    String(req.params.bankAccountId)
  );

  sendSuccess(res, 200, "Bank account deleted successfully", result);
});

export const setDefaultBankAccount = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await vendorProfileService.setDefaultVendorBankAccount(
    vendorId,
    String(req.params.bankAccountId)
  );

  sendSuccess(res, 200, "Default bank account updated successfully", result);
});

// =============================================================================
// PAYMENT WALLETS / UPI CRUD
// =============================================================================

export const addWallet = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await vendorProfileService.addVendorWallet(
    vendorId,
    req.body ?? {},
    req.file ?? null
  );

  sendSuccess(res, 201, "Wallet added successfully", result);
});

export const getWallets = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const wallets = await vendorProfileService.getVendorWallets(vendorId);

  sendSuccess(res, 200, "Wallets retrieved successfully", { wallets });
});

export const updateWallet = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await vendorProfileService.updateVendorWallet(
    vendorId,
    String(req.params.walletSubId),
    req.body ?? {},
    req.file ?? null
  );

  sendSuccess(res, 200, "Wallet updated successfully", result);
});

export const deleteWallet = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await vendorProfileService.deleteVendorWallet(
    vendorId,
    String(req.params.walletSubId)
  );

  sendSuccess(res, 200, "Wallet deleted successfully", result);
});

export const setDefaultWallet = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await vendorProfileService.setDefaultVendorWallet(
    vendorId,
    String(req.params.walletSubId)
  );

  sendSuccess(res, 200, "Default wallet updated successfully", result);
});

// =============================================================================
// VENDOR DOCUMENTS CRUD
// =============================================================================

export const getDocuments = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const documents = await vendorProfileService.getVendorDocuments(vendorId);

  sendSuccess(res, 200, "Vendor documents retrieved successfully", {
    documents,
  });
});

export const uploadDocument = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const document = await vendorProfileService.uploadVendorDocument(
    vendorId,
    req.body ?? {},
    req.file ?? null
  );

  sendSuccess(res, 201, "Vendor document uploaded successfully", { document });
});

export const deleteDocument = asyncHandler(async (req, res) => {
  const vendorId = requireVendorId(req);
  const result = await vendorProfileService.deleteVendorDocument(
    vendorId,
    String(req.params.documentId)
  );

  sendSuccess(res, 200, "Vendor document deleted successfully", result);
});

// =============================================================================
// ADMIN VENDOR MANAGEMENT CONTROLLERS
// =============================================================================

export const getPendingVendors = asyncHandler(async (req, res) => {
  const result = await vendorProfileService.getPendingVendorsAdmin(req.query);

  sendSuccess(res, 200, "Pending vendors retrieved successfully", result);
});

export const getAllVendors = asyncHandler(async (req, res) => {
  const result = await vendorProfileService.getAllVendorsAdmin(req.query);

  sendSuccess(res, 200, "Vendors retrieved successfully", result);
});

export const getVendorByIdAdmin = asyncHandler(async (req, res) => {
  const vendor = await vendorProfileService.getVendorByIdAdmin(
    String(req.params.vendorId)
  );

  sendSuccess(res, 200, "Vendor details retrieved successfully", { vendor });
});

export const approveVendor = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const vendor = await vendorProfileService.approveVendorAdmin(
    String(req.params.vendorId),
    adminId
  );

  sendSuccess(res, 200, "Vendor approved successfully", { vendor });
});

export const rejectVendor = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const vendor = await vendorProfileService.rejectVendorAdmin(
    String(req.params.vendorId),
    String(req.body?.rejectionReason ?? ""),
    adminId
  );

  sendSuccess(res, 200, "Vendor rejected successfully", { vendor });
});

export const activateVendor = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const vendor = await vendorProfileService.setVendorActiveStatusAdmin(
    String(req.params.vendorId),
    true,
    adminId
  );

  sendSuccess(res, 200, "Vendor account activated successfully", { vendor });
});

export const deactivateVendor = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const vendor = await vendorProfileService.setVendorActiveStatusAdmin(
    String(req.params.vendorId),
    false,
    adminId
  );

  sendSuccess(res, 200, "Vendor account deactivated successfully", { vendor });
});

export const setVendorWithdrawalEligibility = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const isEligible = Boolean(req.body?.isWithdrawalEligible);
  const reason = String(req.body?.reason ?? "");
  const vendor =
    await vendorProfileService.setVendorWithdrawalEligibilityAdmin(
      String(req.params.vendorId),
      isEligible,
      reason,
      adminId
    );

  sendSuccess(
    res,
    200,
    isEligible
      ? "Vendor withdrawal eligibility enabled successfully"
      : "Vendor withdrawal eligibility disabled successfully",
    { vendor }
  );
});

export const reviewVendorDocument = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const document = await vendorProfileService.reviewVendorDocumentAdmin(
    String(req.params.vendorId),
    String(req.params.documentId),
    req.body ?? {},
    adminId
  );

  sendSuccess(res, 200, "Vendor document status updated successfully", {
    document,
  });
});

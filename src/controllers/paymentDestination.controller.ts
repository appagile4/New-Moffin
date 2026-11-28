import * as destinationService from "../services/paymentDestination.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  requireAdminId,
  sendSuccess,
} from "../utils/controllerHelpers.js";

export const createDestination = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const destination = await destinationService.createDestination(
    req.body ?? {},
    req.file ?? null,
    adminId
  );

  sendSuccess(res, 201, "Payment destination created successfully", {
    destination,
  });
});

export const getVendorDestinations = asyncHandler(async (req, res) => {
  const vendor = req.vendor;
  const result = await destinationService.getDestinationsForVendor(
    {
      countryIso: vendor?.countryIso,
      countryCode: vendor?.countryCode,
      mobileNumber: vendor?.mobileNumber,
    },
    req.query
  );

  sendSuccess(res, 200, "Payment destinations retrieved successfully", result);
});

export const getAdminDestinations = asyncHandler(async (req, res) => {
  const result = await destinationService.getDestinationsForAdmin(req.query);

  sendSuccess(res, 200, "Payment destinations retrieved successfully", result);
});

export const getDestinationById = asyncHandler(async (req, res) => {
  const destination = await destinationService.getDestinationById(
    String(req.params.id)
  );

  sendSuccess(res, 200, "Payment destination retrieved successfully", {
    destination,
  });
});

export const updateDestination = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const destination = await destinationService.updateDestination(
    String(req.params.id),
    req.body ?? {},
    req.file ?? null,
    adminId
  );

  sendSuccess(res, 200, "Payment destination updated successfully", {
    destination,
  });
});

export const toggleDestinationActive = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const destination = await destinationService.toggleDestinationActive(
    String(req.params.id),
    adminId
  );

  sendSuccess(
    res,
    200,
    `Payment destination ${destination.isActive ? "activated" : "deactivated"} successfully`,
    { destination }
  );
});

export const deleteDestination = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  await destinationService.deleteDestination(String(req.params.id), adminId);

  sendSuccess(res, 200, "Payment destination deleted successfully");
});

export const seedCatalogDestinations = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const result = await destinationService.replaceAllWithCountryCatalog(
    adminId
  );

  sendSuccess(
    res,
    200,
    `Replaced ${result.deletedCount} old destination(s) with ${result.insertedCount} country banks & wallets`,
    result
  );
});

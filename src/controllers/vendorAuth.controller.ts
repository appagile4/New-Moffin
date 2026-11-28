import {
  loginVendorInDb,
  registerVendorInDb,
  requestVendorLoginOtpInDb,
  resendVendorOtpInDb,
  updateVendorProfilePhotoInDb,
  verifyVendorLoginOtpInDb,
  verifyVendorOtpInDb,
} from "../services/vendorAuth.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { searchCountries } from "../utils/countryCodes.js";

export const registerVendor = asyncHandler(async (req, res) => {
  const result = await registerVendorInDb(req.body ?? {}, req.file?.buffer);

  res.status(201).json({
    success: true,
    message:
      "Verification OTP sent to your email address. Please enter the OTP to verify your account.",
    data: result,
  });
});

export const verifyVendorOtp = asyncHandler(async (req, res) => {
  const result = await verifyVendorOtpInDb(req.body ?? {});

  res.status(200).json({
    success: true,
    message: "Email verified successfully. Account activated.",
    data: {
      token: result.token,
      vendor: result.vendor,
    },
  });
});

export const resendVendorOtp = asyncHandler(async (req, res) => {
  const result = await resendVendorOtpInDb(req.body ?? {});

  res.status(200).json({
    success: true,
    message: "A new verification OTP has been sent to your email address.",
    data: result,
  });
});

export const loginVendor = asyncHandler(async (req, res) => {
  const result = await loginVendorInDb(req.body ?? {});

  res.status(200).json({
    success: true,
    message: "Login successful",
    data: {
      token: result.token,
      vendor: result.vendor,
    },
  });
});

export const requestVendorLoginOtp = asyncHandler(async (req, res) => {
  const result = await requestVendorLoginOtpInDb(req.body ?? {});

  res.status(200).json({
    success: true,
    message: "Login OTP sent to your email address.",
    data: result,
  });
});

export const verifyVendorLoginOtp = asyncHandler(async (req, res) => {
  const result = await verifyVendorLoginOtpInDb(req.body ?? {});

  res.status(200).json({
    success: true,
    message: "Login with OTP successful",
    data: {
      token: result.token,
      vendor: result.vendor,
    },
  });
});

export const getVendorProfile = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    message: "Vendor profile retrieved successfully",
    data: {
      vendor: req.vendor,
    },
  });
});

export const updateVendorProfilePhoto = asyncHandler(async (req, res) => {
  const vendorId = req.vendor?.id;
  if (!vendorId) {
    res.status(401).json({
      success: false,
      message: "Vendor authentication required.",
    });
    return;
  }

  const vendor = await updateVendorProfilePhotoInDb(vendorId, req.file?.buffer);
  res.status(200).json({
    success: true,
    message: "Profile photo uploaded to Cloudinary and stored successfully.",
    data: {
      vendor,
      profilePhoto: vendor.profilePhoto,
    },
  });
});

export const getCountryCodes = asyncHandler(async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const countries = searchCountries(search);

  res.status(200).json({
    success: true,
    message: "Country codes retrieved successfully",
    data: {
      count: countries.length,
      countries,
    },
  });
});

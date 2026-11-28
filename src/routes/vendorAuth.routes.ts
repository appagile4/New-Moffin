import { Router } from "express";
import {
  getCountryCodes,
  getVendorProfile,
  loginVendor,
  registerVendor,
  requestVendorLoginOtp,
  resendVendorOtp,
  updateVendorProfilePhoto,
  verifyVendorLoginOtp,
  verifyVendorOtp,
} from "../controllers/vendorAuth.controller.js";
import { authenticateVendor } from "../middleware/authMiddleware.js";
import { uploadOptionalProfilePhoto } from "../middleware/uploadMiddleware.js";

const router = Router();

router.get("/country-codes", getCountryCodes);
router.post("/register", uploadOptionalProfilePhoto, registerVendor);
router.post("/signup", uploadOptionalProfilePhoto, registerVendor);
router.post("/verify-otp", verifyVendorOtp);
router.post("/verify-email", verifyVendorOtp);
router.post("/resend-otp", resendVendorOtp);
router.post("/login", loginVendor);
router.post("/login-otp/request", requestVendorLoginOtp);
router.post("/login-otp/verify", verifyVendorLoginOtp);
router.post("/login/otp/request", requestVendorLoginOtp);
router.post("/login/otp/verify", verifyVendorLoginOtp);
router.get("/me", authenticateVendor, getVendorProfile);
router.patch(
  "/me/profile-photo",
  authenticateVendor,
  uploadOptionalProfilePhoto,
  updateVendorProfilePhoto
);
router.post(
  "/me/profile-photo",
  authenticateVendor,
  uploadOptionalProfilePhoto,
  updateVendorProfilePhoto
);

export default router;

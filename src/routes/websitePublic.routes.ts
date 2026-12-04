import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as websiteCmsController from "../controllers/websiteCms.controller.js";

const router = Router();

const publicSubmissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many submissions received. Please try again shortly.",
  },
});

router.get("/public", websiteCmsController.getPublicBundle);
router.get("/app-build", websiteCmsController.getPublicAppBuildMetadata);
router.get("/app-download", websiteCmsController.downloadPublicAppBuild);
router.get("/blogs", websiteCmsController.listPublicBlogs);
router.get("/blogs/:slug", websiteCmsController.getPublicBlogDetail);
router.post(
  "/inquiries",
  publicSubmissionLimiter,
  websiteCmsController.createPublicInquiry
);
router.post(
  "/reviews",
  publicSubmissionLimiter,
  websiteCmsController.createPublicReview
);

export default router;

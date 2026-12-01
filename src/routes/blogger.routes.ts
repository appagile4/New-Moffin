import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as websiteCmsController from "../controllers/websiteCms.controller.js";
import { authenticateBlogger } from "../middleware/bloggerAuthMiddleware.js";
import { uploadOptionalBlogCover } from "../middleware/uploadMiddleware.js";
import { validateUuidParam } from "../middleware/vendorAdminMiddleware.js";

const router = Router();

const bloggerAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts. Please wait a few minutes.",
  },
});

router.post("/login", bloggerAuthLimiter, websiteCmsController.bloggerLogin);
router.post("/logout", websiteCmsController.bloggerLogout);

router.get(
  "/dashboard",
  authenticateBlogger,
  websiteCmsController.bloggerDashboard
);
router.post(
  "/posts",
  authenticateBlogger,
  websiteCmsController.bloggerCreatePost
);
router.patch(
  "/posts/:postId",
  authenticateBlogger,
  validateUuidParam("postId"),
  websiteCmsController.bloggerUpdatePost
);
router.delete(
  "/posts/:postId",
  authenticateBlogger,
  validateUuidParam("postId"),
  websiteCmsController.bloggerDeletePost
);
router.post(
  "/upload-image",
  authenticateBlogger,
  uploadOptionalBlogCover,
  websiteCmsController.bloggerUploadImage
);
router.patch(
  "/reviews/:reviewId",
  authenticateBlogger,
  validateUuidParam("reviewId"),
  websiteCmsController.bloggerModerateReview
);

export default router;

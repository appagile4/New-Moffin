import type { CookieOptions } from "express";
import { buildSessionCookieOptions } from "../config/cors.js";
import { env } from "../config/env.js";
import { BLOGGER_ACCESS_COOKIE } from "../middleware/bloggerAuthMiddleware.js";
import { AppError } from "../middleware/errorHandler.js";
import * as websiteCmsService from "../services/websiteCms.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAdminId, sendSuccess } from "../utils/controllerHelpers.js";

const BLOGGER_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const buildBloggerCookieOptions = (): CookieOptions =>
  buildSessionCookieOptions(BLOGGER_COOKIE_MAX_AGE_MS);

// -------------------- PUBLIC WEBSITE CONTROLLERS --------------------

export const getPublicBundle = asyncHandler(async (_req, res) => {
  const data = await websiteCmsService.getPublicWebsiteBundle();
  sendSuccess(res, 200, "Website content retrieved successfully", data);
});

export const getPublicAppBuildMetadata = asyncHandler(async (_req, res) => {
  const data = await websiteCmsService.getPublicAppBuildMetadata();
  sendSuccess(res, 200, "App build metadata retrieved successfully", data);
});

export const downloadPublicAppBuild = asyncHandler(async (_req, res) => {
  const fileInfo = await websiteCmsService.getPublicAppBuildFileForDownload();
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Content-Type", fileInfo.mimeType);
  if (fileInfo.version) {
    res.setHeader("X-App-Version", fileInfo.version);
  }
  await new Promise<void>((resolve, reject) => {
    res.download(fileInfo.filePath, fileInfo.downloadName, (err) => {
      if (err && !res.headersSent) {
        reject(err);
        return;
      }
      resolve();
    });
  });
});

export const listPublicBlogs = asyncHandler(async (req, res) => {
  const category =
    typeof req.query.category === "string" ? req.query.category : undefined;
  const search =
    typeof req.query.search === "string" ? req.query.search : undefined;
  const data = await websiteCmsService.getPublicBlogs({ category, search });
  sendSuccess(res, 200, "Published blog articles retrieved successfully", data);
});

export const getPublicBlogDetail = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug || "");
  const data = await websiteCmsService.getPublicBlogBySlug(slug);
  sendSuccess(res, 200, "Blog article retrieved successfully", data);
});

export const createPublicInquiry = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.submitPublicInquiry({
    ...body,
    ipAddress: req.ip ?? null,
  });
  sendSuccess(res, 201, "Your inquiry has been received by our team.", data);
});

export const createPublicReview = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.submitPublicReview(body);
  sendSuccess(
    res,
    201,
    "Thank you! Your review has been submitted for editorial approval.",
    data
  );
});

// -------------------- SUPERADMIN WEBSITE CONTROLLERS --------------------

export const adminGetOverview = asyncHandler(async (_req, res) => {
  const data = await websiteCmsService.adminGetWebsiteOverview();
  sendSuccess(res, 200, "Website CMS overview retrieved successfully", data);
});

export const adminUpdateInquiry = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.adminUpdateInquiry(
    String(req.params.inquiryId),
    { status: body.status, adminNotes: body.adminNotes },
    adminId
  );
  sendSuccess(res, 200, "Inquiry updated successfully", data);
});

export const adminDeleteInquiry = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const data = await websiteCmsService.adminDeleteInquiry(
    String(req.params.inquiryId),
    adminId
  );
  sendSuccess(res, 200, "Inquiry removed successfully", data);
});

export const adminUpdateSettings = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.adminUpdateWebsiteSettings(
    body,
    adminId
  );
  sendSuccess(
    res,
    200,
    "Website social media & contact settings saved successfully",
    data
  );
});

export const adminUploadAppBuild = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.adminUploadWebsiteAppBuild(
    req.file,
    {
      version: body.version,
      notes: body.notes,
    },
    adminId
  );
  sendSuccess(
    res,
    200,
    data.replacedPreviousBuild
      ? "New app build uploaded and previous build deleted successfully"
      : "App build uploaded successfully",
    data
  );
});

export const adminDeleteAppBuild = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const data = await websiteCmsService.adminDeleteWebsiteAppBuild(adminId);
  sendSuccess(res, 200, "App build deleted from server successfully", data);
});

export const adminInitChunkedAppBuild = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.initWebsiteAppBuildChunkSession(
    {
      fileName: body.fileName,
      fileSize: body.fileSize,
      totalChunks: body.totalChunks,
      chunkSize: body.chunkSize,
      version: body.version,
      notes: body.notes,
    },
    adminId
  );
  sendSuccess(res, 201, "Chunked app build upload session initialized", data);
});

export const adminUploadAppBuildChunk = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const uploadId = String(req.params.uploadId);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.saveWebsiteAppBuildChunk(
    uploadId,
    body.chunkIndex ?? req.query.chunkIndex,
    req.file,
    adminId
  );
  sendSuccess(res, 200, "App build chunk uploaded", data);
});

export const adminCompleteChunkedAppBuild = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const uploadId = String(req.params.uploadId);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.completeWebsiteAppBuildChunkSession(
    uploadId,
    {
      version: body.version,
      notes: body.notes,
    },
    adminId
  );
  sendSuccess(
    res,
    200,
    data.replacedPreviousBuild
      ? "New app build uploaded and previous build deleted successfully"
      : "App build uploaded successfully",
    data
  );
});

export const adminAbortChunkedAppBuild = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const uploadId = String(req.params.uploadId);
  const data = await websiteCmsService.abortWebsiteAppBuildChunkSession(
    uploadId,
    adminId
  );
  sendSuccess(res, 200, "Chunked app build upload cancelled", data);
});

export const adminCreateBlogger = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.adminCreateBlogger(body, adminId);
  sendSuccess(res, 201, "Blogger account created successfully", data);
});

export const adminToggleBloggerStatus = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const isActive = Boolean(body.isActive);
  const data = await websiteCmsService.adminToggleBloggerStatus(
    String(req.params.bloggerId),
    isActive,
    adminId
  );
  sendSuccess(
    res,
    200,
    `Blogger account ${isActive ? "activated" : "suspended"} successfully`,
    data
  );
});

export const adminResetBloggerPassword = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const newPassword =
    typeof body.password === "string" ? body.password : "";
  const data = await websiteCmsService.adminResetBloggerPassword(
    String(req.params.bloggerId),
    newPassword,
    adminId
  );
  sendSuccess(res, 200, "Blogger password updated successfully", data);
});

export const adminModerateReview = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.moderateWebsiteReview({
    reviewId: String(req.params.reviewId),
    status: body.status,
    bloggerNote: body.bloggerNote,
    actorId: adminId,
    actorRole: "super_admin",
  });
  sendSuccess(res, 200, "Review updated successfully", data);
});

export const adminDeleteReview = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const data = await websiteCmsService.deleteWebsiteReview(
    String(req.params.reviewId),
    adminId
  );
  sendSuccess(res, 200, "Review deleted successfully", data);
});

// -------------------- BLOGGER PANEL CONTROLLERS --------------------

export const bloggerLogin = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.loginBlogger({
    email: body.email,
    password: body.password,
  });
  res.cookie(BLOGGER_ACCESS_COOKIE, data.token, buildBloggerCookieOptions());
  sendSuccess(res, 200, "Blogger authenticated successfully", data);
});

export const bloggerLogout = asyncHandler(async (_req, res) => {
  const { maxAge: _maxAge, ...clearCookieOptions } = buildSessionCookieOptions(
    BLOGGER_COOKIE_MAX_AGE_MS
  );
  res.clearCookie(BLOGGER_ACCESS_COOKIE, clearCookieOptions);
  sendSuccess(res, 200, "Blogger signed out successfully", {});
});

export const bloggerDashboard = asyncHandler(async (req, res) => {
  if (!req.blogger) {
    throw new AppError("Blogger authentication required.", 401);
  }
  const data = await websiteCmsService.getBloggerDashboardBundle(req.blogger);
  sendSuccess(res, 200, "Blogger workspace loaded successfully", data);
});

export const bloggerCreatePost = asyncHandler(async (req, res) => {
  if (!req.blogger) {
    throw new AppError("Blogger authentication required.", 401);
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.createBloggerPost(req.blogger, body);
  sendSuccess(res, 201, "Blog article created successfully", data);
});

export const bloggerUpdatePost = asyncHandler(async (req, res) => {
  if (!req.blogger) {
    throw new AppError("Blogger authentication required.", 401);
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.updateBloggerPost(
    req.blogger,
    String(req.params.postId),
    body
  );
  sendSuccess(res, 200, "Blog article updated successfully", data);
});

export const bloggerDeletePost = asyncHandler(async (req, res) => {
  if (!req.blogger) {
    throw new AppError("Blogger authentication required.", 401);
  }
  const data = await websiteCmsService.deleteBloggerPost(
    req.blogger,
    String(req.params.postId)
  );
  sendSuccess(res, 200, "Blog article deleted successfully", data);
});

export const bloggerUploadImage = asyncHandler(async (req, res) => {
  if (!req.blogger) {
    throw new AppError("Blogger authentication required.", 401);
  }
  const data = await websiteCmsService.uploadBloggerCoverImage(req.file);
  sendSuccess(res, 201, "Blog cover image uploaded successfully", data);
});

export const bloggerModerateReview = asyncHandler(async (req, res) => {
  if (!req.blogger) {
    throw new AppError("Blogger authentication required.", 401);
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await websiteCmsService.moderateWebsiteReview({
    reviewId: String(req.params.reviewId),
    status: body.status,
    bloggerNote: body.bloggerNote,
    actorId: req.blogger.id,
    actorRole: "blogger",
  });
  sendSuccess(res, 200, "Review updated successfully", data);
});

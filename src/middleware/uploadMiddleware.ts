import type { RequestHandler } from "express";
import multer from "multer";
import { AppError } from "./errorHandler.js";
import {
  ensureAppBuildsDirSync,
  generateAppBuildDiskFilename,
  getSafeAppBuildExtension,
  MAX_APP_BUILD_BYTES,
} from "../utils/appBuildStorage.js";

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
  "image/gif",
  "image/avif",
]);

const ALLOWED_IMAGE_EXTENSION_REGEX = /\.(jpe?g|png|webp|heic|heif|gif|avif)$/i;
const ALLOWED_DOCUMENT_EXTENSION_REGEX =
  /\.(jpe?g|png|webp|heic|heif|gif|avif|pdf)$/i;

const isSupportedUploadFile = (
  file: Express.Multer.File,
  allowPdf: boolean
): boolean => {
  const mime = (file.mimetype || "").split(";")[0].trim().toLowerCase();
  if (ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return true;
  }
  if (allowPdf && mime === "application/pdf") {
    return true;
  }
  if (
    mime === "application/octet-stream" ||
    mime === "image" ||
    mime === "image/*"
  ) {
    const extRegex = allowPdf
      ? ALLOWED_DOCUMENT_EXTENSION_REGEX
      : ALLOWED_IMAGE_EXTENSION_REGEX;
    return extRegex.test(file.originalname || "");
  }
  return false;
};

const createOptionalUploadMiddleware = (
  fieldName: string,
  allowPdf = false,
  maxBytes = 10 * 1024 * 1024
): RequestHandler => {
  const uploader = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxBytes,
    },
    fileFilter: (_req, file, cb) => {
      if (isSupportedUploadFile(file, allowPdf)) {
        cb(null, true);
        return;
      }
      cb(
        new AppError(
          allowPdf
            ? "Only JPEG, PNG, WEBP, HEIC, HEIF, GIF, AVIF, and PDF files are allowed"
            : "Only JPEG, PNG, WEBP, HEIC, HEIF, GIF, and AVIF image files are allowed",
          400
        )
      );
    },
  });

  return (req, res, next) => {
    uploader.single(fieldName)(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        return next(new AppError(err.message, 400));
      }
      if (err) {
        return next(err);
      }
      next();
    });
  };
};

export const uploadOptionalProfilePhoto =
  createOptionalUploadMiddleware("profilePhoto", false);
export const uploadOptionalWalletQr =
  createOptionalUploadMiddleware("qrCode", false);
export const uploadOptionalPaymentProof =
  createOptionalUploadMiddleware("paymentProof", true);
export const uploadOptionalBlogCover =
  createOptionalUploadMiddleware("coverImage", false);
export const uploadOptionalVendorDocument =
  createOptionalUploadMiddleware("document", true);
export const uploadOptionalNotificationImage =
  createOptionalUploadMiddleware("image", false, 5 * 1024 * 1024);

const appBuildUploader = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        const dir = ensureAppBuildsDirSync();
        cb(null, dir);
      } catch (err) {
        cb(err as Error, "");
      }
    },
    filename: (_req, file, cb) => {
      const ext = getSafeAppBuildExtension(file.originalname || "");
      cb(null, generateAppBuildDiskFilename(ext || ".apk"));
    },
  }),
  limits: {
    fileSize: MAX_APP_BUILD_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    const ext = getSafeAppBuildExtension(file.originalname || "");
    if (!ext) {
      cb(
        new AppError(
          "Only .apk, .aab, .ipa, and .zip app build files are allowed.",
          400
        )
      );
      return;
    }
    cb(null, true);
  },
});

const createAppBuildSingleMiddleware = (
  uploader: multer.Multer,
  fieldName: string,
  limitExceededMessage: string
): RequestHandler => {
  return (req, res, next) => {
    uploader.single(fieldName)(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return next(new AppError(limitExceededMessage, 400));
        }
        return next(new AppError(err.message, 400));
      }
      if (err) {
        return next(err);
      }
      next();
    });
  };
};

export const uploadAppBuildFile: RequestHandler = createAppBuildSingleMiddleware(
  appBuildUploader,
  "appBuild",
  "App build file exceeds the 250 MB maximum upload limit."
);

const appBuildChunkUploader = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
});

export const uploadAppBuildChunk: RequestHandler = createAppBuildSingleMiddleware(
  appBuildChunkUploader,
  "chunk",
  "App build chunk exceeds the 10 MB per-chunk upload limit."
);

export const SUPPORT_ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024;

const ALLOWED_SUPPORT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "video/mp4",
]);

const ALLOWED_SUPPORT_EXTENSION_REGEX = /\.(jpe?g|png|webp|pdf|mp4)$/i;

export const sanitizeUploadFilename = (rawName: string): string => {
  const base = rawName.split(/[\\/]/).pop() || "attachment";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_{2,}/g, "_");
  return cleaned.slice(0, 120) || "attachment";
};

const isSupportedSupportAttachment = (file: Express.Multer.File): boolean => {
  const mime = (file.mimetype || "").split(";")[0].trim().toLowerCase();
  const hasValidExt = ALLOWED_SUPPORT_EXTENSION_REGEX.test(file.originalname || "");
  if (!hasValidExt) return false;
  if (ALLOWED_SUPPORT_MIME_TYPES.has(mime)) return true;
  if (mime === "application/octet-stream") return true;
  return false;
};

const supportAttachmentsUploader = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: SUPPORT_ATTACHMENT_MAX_BYTES,
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    if (isSupportedSupportAttachment(file)) {
      cb(null, true);
      return;
    }
    cb(
      new AppError(
        "Unsupported attachment type or extension. Allowed: JPG, JPEG, PNG, WEBP, PDF, and MP4 (max 15 MB each).",
        400
      )
    );
  },
});

export const uploadSupportAttachments: RequestHandler = (req, res, next) => {
  supportAttachmentsUploader.array("attachments", 5)(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return next(new AppError("Attachment exceeds the 15 MB per-file size limit.", 400));
      }
      if (err.code === "LIMIT_FILE_COUNT") {
        return next(new AppError("Maximum 5 attachments can be uploaded at once.", 400));
      }
      return next(new AppError(err.message, 400));
    }
    if (err) {
      return next(err);
    }
    next();
  });
};

import type { RequestHandler } from "express";
import multer from "multer";
import { AppError } from "./errorHandler.js";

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

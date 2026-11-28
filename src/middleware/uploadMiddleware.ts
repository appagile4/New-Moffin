import type { RequestHandler } from "express";
import multer from "multer";
import { AppError } from "./errorHandler.js";

const ALLOWED_MIME_TYPES = new Set([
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

const ALLOWED_EXTENSION_REGEX = /\.(jpe?g|png|webp|heic|heif|gif|avif)$/i;

const isSupportedImageFile = (file: Express.Multer.File): boolean => {
  const mime = (file.mimetype || "").split(";")[0].trim().toLowerCase();
  if (ALLOWED_MIME_TYPES.has(mime)) {
    return true;
  }
  if (mime === "application/octet-stream" || mime === "image" || mime === "image/*") {
    return ALLOWED_EXTENSION_REGEX.test(file.originalname || "");
  }
  return false;
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (isSupportedImageFile(file)) {
      cb(null, true);
      return;
    }
    cb(
      new AppError(
        "Only JPEG, PNG, WEBP, HEIC, HEIF, GIF, and AVIF image files are allowed",
        400
      )
    );
  },
});

export const uploadOptionalProfilePhoto: RequestHandler = (req, res, next) => {
  const middleware = upload.single("profilePhoto");
  middleware(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return next(new AppError(err.message, 400));
    }
    if (err) {
      return next(err);
    }
    next();
  });
};

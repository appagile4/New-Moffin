import { cloudinary } from "../config/cloudinary.js";
import { env } from "../config/env.js";

export interface CloudinaryUploadResult {
  secure_url: string;
  public_id: string;
}

export const uploadAssetToCloudinary = (
  fileBuffer: Buffer,
  folder: string,
  mimetype?: string | null
): Promise<CloudinaryUploadResult> => {
  const isPdf = (mimetype || "").toLowerCase().includes("pdf");

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      isPdf
        ? {
            folder,
            resource_type: "auto",
          }
        : {
            folder,
            resource_type: "image",
            format: "jpg",
            transformation: [
              { width: 600, height: 600, crop: "limit" },
              { quality: "auto" },
            ],
          },
      (error, result) => {
        if (error || !result?.secure_url || !result.public_id) {
          return reject(
            error || new Error("Cloudinary upload returned empty result")
          );
        }
        resolve({
          secure_url: result.secure_url,
          public_id: result.public_id,
        });
      }
    );
    stream.end(fileBuffer);
  });
};

export const uploadBufferToCloudinary = (
  fileBuffer: Buffer,
  folder = "moffin_vendors/profile_photos"
): Promise<CloudinaryUploadResult> => {
  return uploadAssetToCloudinary(fileBuffer, folder);
};

export const extractCloudinaryPublicId = (
  imageUrl?: string | null
): string | null => {
  if (!imageUrl) return null;
  try {
    const parsed = new URL(imageUrl);
    if (!parsed.hostname.includes("cloudinary.com")) {
      return null;
    }
    const imageMarker = `/${env.cloudinaryCloudName}/image/upload/`;
    const rawMarker = `/${env.cloudinaryCloudName}/raw/upload/`;
    const marker = parsed.pathname.includes(imageMarker)
      ? imageMarker
      : parsed.pathname.includes(rawMarker)
        ? rawMarker
        : null;
    if (!marker) return null;

    const idx = parsed.pathname.indexOf(marker);
    let remainder = parsed.pathname.slice(idx + marker.length);
    remainder = remainder.replace(/^v\d+\//, "");
    const lastDot = remainder.lastIndexOf(".");
    if (lastDot > 0) {
      remainder = remainder.slice(0, lastDot);
    }
    return remainder || null;
  } catch {
    return null;
  }
};

export const destroyCloudinaryAsset = async (
  publicId?: string | null
): Promise<void> => {
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch {
    // Best-effort cleanup for replaced/rolled-back uploaded assets.
  }
};

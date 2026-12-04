import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import type { ProfilePhotoAsset } from "@/services/vendorAuthApi";
import { showPlatformAlert } from "@/utils/platformAlert";

const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  gif: "image/gif",
  avif: "image/avif",
};

const getExtensionFromUriOrName = (value?: string | null): string | null => {
  if (!value) return null;
  const clean = value.split("?")[0]?.split("#")[0] || "";
  const match = clean.match(/\.([a-zA-Z0-9]+)$/);
  return match?.[1]?.toLowerCase() ?? null;
};

export const normalizeProfilePhotoAsset = (
  photo: ProfilePhotoAsset
): { uri: string; fileName: string; mimeType: string } => {
  const uriExt = getExtensionFromUriOrName(photo.uri);
  const nameExt = getExtensionFromUriOrName(photo.fileName);
  const ext = nameExt || uriExt || "jpg";

  const rawMime = photo.mimeType?.split(";")[0]?.trim().toLowerCase() || "";
  const resolvedMime = rawMime.includes("/")
    ? rawMime
    : EXTENSION_TO_MIME[ext] || "image/jpeg";

  const rawName = photo.fileName?.trim();
  const fileName = rawName
    ? getExtensionFromUriOrName(rawName)
      ? rawName
      : `${rawName}.${ext}`
    : `profile_photo.${ext}`;

  return {
    uri: photo.uri,
    fileName,
    mimeType: resolvedMime,
  };
};

export const appendProfilePhotoToFormData = async (
  formData: FormData,
  fieldName: string,
  photo: ProfilePhotoAsset
): Promise<void> => {
  const { uri, fileName, mimeType } = normalizeProfilePhotoAsset(photo);

  if (Platform.OS === "web") {
    const blobRes = await fetch(uri);
    const blob = await blobRes.blob();
    formData.append(fieldName, blob, fileName);
    return;
  }

  formData.append(fieldName, {
    uri,
    name: fileName,
    type: mimeType,
  } as unknown as Blob);
};

export const pickProfilePhotoAsset = async (
  options: { allowsEditing?: boolean } = {}
): Promise<ProfilePhotoAsset | null> => {
  const allowsEditing = options.allowsEditing ?? true;
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    showPlatformAlert(
      "Permission Required",
      "Please grant photo library access to choose an image."
    );
    return null;
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing,
    ...(allowsEditing ? { aspect: [1, 1] as [number, number] } : {}),
    quality: 0.85,
  });

  if (result.canceled || !result.assets[0]) {
    return null;
  }

  const asset = result.assets[0];
  const normalized = normalizeProfilePhotoAsset({
    uri: asset.uri,
    fileName: asset.fileName ?? null,
    mimeType: asset.mimeType ?? null,
  });

  return {
    uri: normalized.uri,
    fileName: normalized.fileName,
    mimeType: normalized.mimeType,
  };
};

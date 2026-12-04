import crypto from "crypto";
import fs from "fs";
import path from "path";

export const APP_BUILDS_DIR = path.resolve(process.cwd(), "uploads", "app-builds");
export const ALLOWED_APP_BUILD_EXTENSIONS = new Set([".apk", ".aab", ".ipa", ".zip"]);
export const MAX_APP_BUILD_BYTES = 250 * 1024 * 1024; // 250 MB

export const ensureAppBuildsDirSync = (): string => {
  fs.mkdirSync(APP_BUILDS_DIR, { recursive: true });
  return APP_BUILDS_DIR;
};

export const ensureAppBuildsDir = async (): Promise<string> => {
  await fs.promises.mkdir(APP_BUILDS_DIR, { recursive: true });
  return APP_BUILDS_DIR;
};

export const getSafeAppBuildExtension = (originalName: string): string => {
  const ext = path.extname(path.basename(originalName || "")).toLowerCase();
  return ALLOWED_APP_BUILD_EXTENSIONS.has(ext) ? ext : "";
};

export const generateAppBuildDiskFilename = (ext: string): string => {
  const normalizedExt = ALLOWED_APP_BUILD_EXTENSIONS.has(ext.toLowerCase())
    ? ext.toLowerCase()
    : ".apk";
  return `moffin-app-${Date.now()}-${crypto.randomUUID().slice(0, 8)}${normalizedExt}`;
};

export const normalizeAppBuildOriginalName = (
  rawName: string,
  fallbackExt = ".apk"
): string => {
  const base = path.basename(String(rawName || "").trim());
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned || cleaned === "." || cleaned === "..") {
    return `Mofinn-App${fallbackExt}`;
  }
  return cleaned.slice(0, 140);
};

export const resolveSafeAppBuildPath = (
  storedFileName?: string | null
): string | null => {
  if (!storedFileName || typeof storedFileName !== "string") {
    return null;
  }
  const trimmed = storedFileName.trim();
  if (
    !trimmed ||
    trimmed === "." ||
    trimmed === ".." ||
    /[\\/]/.test(trimmed) ||
    path.basename(trimmed) !== trimmed
  ) {
    return null;
  }

  const rootWithSep = APP_BUILDS_DIR.endsWith(path.sep)
    ? APP_BUILDS_DIR
    : `${APP_BUILDS_DIR}${path.sep}`;
  const candidate = path.resolve(APP_BUILDS_DIR, trimmed);
  if (!candidate.startsWith(rootWithSep)) {
    return null;
  }
  return candidate;
};

export const hasStoredAppBuildFile = (
  storedFileName?: string | null
): boolean => {
  const absPath = resolveSafeAppBuildPath(storedFileName);
  if (!absPath) return false;
  try {
    return fs.statSync(absPath).isFile();
  } catch {
    return false;
  }
};

export const deleteStoredAppBuildFile = async (
  storedFileName?: string | null
): Promise<boolean> => {
  const absPath = resolveSafeAppBuildPath(storedFileName);
  if (!absPath) return false;
  try {
    await fs.promises.unlink(absPath);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== "ENOENT") {
      console.warn(`[AppBuildStorage] Failed deleting file ${absPath}:`, err);
    }
    return false;
  }
};

export const purgeAllAppBuildFilesExcept = async (
  keepFileName?: string | null,
  options?: { minAgeMs?: number }
): Promise<number> => {
  await ensureAppBuildsDir();
  const entries = await fs.promises.readdir(APP_BUILDS_DIR, {
    withFileTypes: true,
  });

  const minAgeMs = options?.minAgeMs ?? 0;
  const now = Date.now();
  let deletedCount = 0;

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (keepFileName && entry.name === keepFileName) continue;
    if (minAgeMs > 0) {
      const candidatePath = resolveSafeAppBuildPath(entry.name);
      if (!candidatePath) continue;
      try {
        const stat = await fs.promises.stat(candidatePath);
        if (now - stat.mtimeMs < minAgeMs) {
          continue;
        }
      } catch {
        continue;
      }
    }
    const deleted = await deleteStoredAppBuildFile(entry.name);
    if (deleted) {
      deletedCount += 1;
    }
  }
  return deletedCount;
};

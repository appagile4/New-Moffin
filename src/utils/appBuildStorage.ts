import crypto from "crypto";
import fs from "fs";
import path from "path";

export const APP_BUILDS_DIR = path.resolve(process.cwd(), "uploads", "app-builds");
export const APP_BUILD_CHUNKS_DIR = path.join(APP_BUILDS_DIR, ".chunks");
export const ALLOWED_APP_BUILD_EXTENSIONS = new Set([".apk", ".aab", ".ipa", ".zip"]);
export const MAX_APP_BUILD_BYTES = 250 * 1024 * 1024; // 250 MB
export const APP_BUILD_CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB
export const APP_BUILD_MAX_CHUNK_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const APP_BUILD_CHUNK_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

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

const CHUNK_UPLOAD_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const resolveSafeChunkDir = (uploadId?: string | null): string | null => {
  if (!uploadId || typeof uploadId !== "string") {
    return null;
  }
  const trimmed = uploadId.trim();
  if (!CHUNK_UPLOAD_UUID_REGEX.test(trimmed)) {
    return null;
  }
  const chunksRootWithSep = APP_BUILD_CHUNKS_DIR.endsWith(path.sep)
    ? APP_BUILD_CHUNKS_DIR
    : `${APP_BUILD_CHUNKS_DIR}${path.sep}`;
  const candidate = path.resolve(APP_BUILD_CHUNKS_DIR, trimmed);
  if (!candidate.startsWith(chunksRootWithSep)) {
    return null;
  }
  return candidate;
};

export const ensureChunkDir = async (uploadId: string): Promise<string> => {
  const dir = resolveSafeChunkDir(uploadId);
  if (!dir) {
    throw new Error("Invalid chunk upload session id");
  }
  await fs.promises.mkdir(dir, { recursive: true });
  return dir;
};

export const deleteChunkDir = async (uploadId: string): Promise<void> => {
  const dir = resolveSafeChunkDir(uploadId);
  if (!dir) return;
  try {
    await fs.promises.rm(dir, { recursive: true, force: true });
  } catch (err) {
    console.warn(`[AppBuildStorage] Failed deleting chunk dir ${dir}:`, err);
  }
};

export const purgeExpiredChunkSessions = async (
  maxAgeMs = APP_BUILD_CHUNK_SESSION_TTL_MS
): Promise<number> => {
  try {
    await fs.promises.mkdir(APP_BUILD_CHUNKS_DIR, { recursive: true });
    const entries = await fs.promises.readdir(APP_BUILD_CHUNKS_DIR, {
      withFileTypes: true,
    });
    const now = Date.now();
    let deletedCount = 0;

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dirPath = resolveSafeChunkDir(entry.name);
      if (!dirPath) continue;
      try {
        const stat = await fs.promises.stat(dirPath);
        if (now - stat.mtimeMs >= maxAgeMs) {
          await fs.promises.rm(dirPath, { recursive: true, force: true });
          deletedCount += 1;
        }
      } catch {
        // Ignore directories removed concurrently
      }
    }
    return deletedCount;
  } catch (err) {
    console.warn("[AppBuildStorage] Failed purging expired chunk dirs:", err);
    return 0;
  }
};

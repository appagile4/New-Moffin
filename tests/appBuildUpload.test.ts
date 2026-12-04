import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import type { Server } from "node:http";
import path from "node:path";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { disconnectDatabase, prisma } from "../src/config/database.js";
import { env } from "../src/config/env.js";
import {
  APP_BUILDS_DIR,
  ensureAppBuildsDir,
  resolveSafeAppBuildPath,
} from "../src/utils/appBuildStorage.js";

const listFilesInAppBuildsDir = (): string[] => {
  if (!fs.existsSync(APP_BUILDS_DIR)) return [];
  return fs
    .readdirSync(APP_BUILDS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
};

const runAppBuildLifecycleTests = async () => {
  let server: Server | null = null;
  let superAdminId: string | null = null;
  let staffAdminId: string | null = null;
  let hadPreexistingSettings = false;
  let preexistingSettingsBackup: Record<string, unknown> | null = null;
  let preexistingFileBackupBuffer: Buffer | null = null;

  try {
    await ensureAppBuildsDir();

    // Backup any existing WebsiteSettings & active file so the test leaves DB/disk clean
    const existingSettings = await prisma.websiteSettings.findUnique({
      where: { id: "default" },
    });
    if (existingSettings) {
      hadPreexistingSettings = true;
      preexistingSettingsBackup = { ...existingSettings };
      const existingPath = resolveSafeAppBuildPath(
        existingSettings.appBuildFileName
      );
      if (existingPath && fs.existsSync(existingPath)) {
        preexistingFileBackupBuffer = fs.readFileSync(existingPath);
      }
      // Clear appBuild columns temporarily for clean lifecycle test if one already existed
      if (existingSettings.appBuildFileName) {
        await prisma.websiteSettings.update({
          where: { id: "default" },
          data: {
            appBuildFileName: null,
            appBuildOriginalName: null,
            appBuildVersion: null,
            appBuildSizeBytes: null,
            appBuildMimeType: null,
            appBuildNotes: null,
            appBuildUploadedAt: null,
          },
        });
        if (existingPath && fs.existsSync(existingPath)) {
          fs.unlinkSync(existingPath);
        }
      }
    }

    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const ts = Date.now();
    const superEmail = `qa_appbuild_super_${ts}@qa_audit.test`;
    const staffEmail = `qa_appbuild_staff_${ts}@qa_audit.test`;
    const hash = await bcrypt.hash(`Pass!${ts}`, 10);

    const [superAdmin, staffAdmin] = await Promise.all([
      prisma.adminAccount.create({
        data: {
          name: "QA App Build SuperAdmin",
          email: superEmail,
          passwordHash: hash,
          role: "super_admin",
          isActive: true,
        },
      }),
      prisma.adminAccount.create({
        data: {
          name: "QA App Build Regular Admin",
          email: staffEmail,
          passwordHash: hash,
          role: "admin",
          isActive: true,
        },
      }),
    ]);
    superAdminId = superAdmin.id;
    staffAdminId = staffAdmin.id;

    const superToken = jwt.sign(
      { id: superAdmin.id, role: "super_admin", email: superEmail },
      env.jwtSecret,
      { expiresIn: "1h" }
    );
    const staffToken = jwt.sign(
      { id: staffAdmin.id, role: "admin", email: staffEmail },
      env.jwtSecret,
      { expiresIn: "1h" }
    );

    // 1. RBAC checks
    const unauthRes = await fetch(`${baseUrl}/api/admin/website/app-build`, {
      method: "POST",
    });
    assert.equal(unauthRes.status, 401);

    const staffRes = await fetch(`${baseUrl}/api/admin/website/app-build`, {
      method: "POST",
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(staffRes.status, 403);

    // 2. Empty state checks
    const [initPublicRes, initMetaRes, initDownloadRes] = await Promise.all([
      fetch(`${baseUrl}/api/website/public`),
      fetch(`${baseUrl}/api/website/app-build`),
      fetch(`${baseUrl}/api/website/app-download`),
    ]);
    assert.equal(initPublicRes.status, 200);
    assert.equal(initMetaRes.status, 200);
    assert.equal(initDownloadRes.status, 404);
    const initMeta = (await initMetaRes.json()) as {
      data: { available: boolean };
    };
    assert.equal(initMeta.data.available, false);

    // 3. Disallowed extension (.exe) & missing file rejected with 400
    const missingFileRes = await fetch(`${baseUrl}/api/admin/website/app-build`, {
      method: "POST",
      headers: { Authorization: `Bearer ${superToken}` },
      body: new FormData(),
    });
    assert.equal(missingFileRes.status, 400);

    const badExtForm = new FormData();
    badExtForm.append(
      "appBuild",
      new Blob([Buffer.from("MZ-fake-exe")], {
        type: "application/octet-stream",
      }),
      "malware.exe"
    );
    const badExtRes = await fetch(`${baseUrl}/api/admin/website/app-build`, {
      method: "POST",
      headers: { Authorization: `Bearer ${superToken}` },
      body: badExtForm,
    });
    assert.equal(badExtRes.status, 400);
    assert.equal(listFilesInAppBuildsDir().length, 0);

    // 4. Upload Build #1 (moffin-v1.0.0.apk)
    const build1Bytes = Buffer.concat([
      Buffer.from("PK\x03\x04MOFFIN-APK-V1-"),
      crypto.randomBytes(8192),
    ]);
    const form1 = new FormData();
    form1.append(
      "appBuild",
      new Blob([build1Bytes], {
        type: "application/vnd.android.package-archive",
      }),
      "moffin-v1.0.0.apk"
    );
    form1.append("version", "1.0.0");
    form1.append("notes", "Initial QA Android release");

    const upload1Res = await fetch(`${baseUrl}/api/admin/website/app-build`, {
      method: "POST",
      headers: { Authorization: `Bearer ${superToken}` },
      body: form1,
    });
    assert.equal(upload1Res.status, 200);
    const upload1Json = (await upload1Res.json()) as {
      data: {
        replacedPreviousBuild: boolean;
        settings: {
          appBuildFileName: string;
          appBuildOriginalName: string;
          appBuildVersion: string;
          appBuildSizeBytes: number;
          appBuildAvailable: boolean;
        };
      };
    };
    const storedBuild1 = upload1Json.data.settings.appBuildFileName;
    assert.equal(upload1Json.data.replacedPreviousBuild, false);
    assert.equal(upload1Json.data.settings.appBuildAvailable, true);
    assert.equal(upload1Json.data.settings.appBuildVersion, "1.0.0");
    assert.equal(upload1Json.data.settings.appBuildSizeBytes, build1Bytes.length);
    assert.deepEqual(listFilesInAppBuildsDir(), [storedBuild1]);

    // Verify public download streams exact Build #1 bytes
    const download1Res = await fetch(`${baseUrl}/api/website/app-download`);
    assert.equal(download1Res.status, 200);
    const cd1 = download1Res.headers.get("content-disposition") ?? "";
    assert.ok(cd1.includes("moffin-v1.0.0.apk"));
    const downloaded1Bytes = Buffer.from(await download1Res.arrayBuffer());
    assert.equal(downloaded1Bytes.equals(build1Bytes), true);

    // 5. Upload Build #2 (moffin-v2.0.0.apk) -> MUST delete Build #1 from filesystem!
    const build2Bytes = Buffer.concat([
      Buffer.from("PK\x03\x04MOFFIN-APK-V2-"),
      crypto.randomBytes(12288),
    ]);
    const form2 = new FormData();
    form2.append(
      "appBuild",
      new Blob([build2Bytes], {
        type: "application/vnd.android.package-archive",
      }),
      "moffin-v2.0.0.apk"
    );
    form2.append("version", "2.0.0");
    form2.append("notes", "Second release replacing v1");

    const upload2Res = await fetch(`${baseUrl}/api/admin/website/app-build`, {
      method: "POST",
      headers: { Authorization: `Bearer ${superToken}` },
      body: form2,
    });
    assert.equal(upload2Res.status, 200);
    const upload2Json = (await upload2Res.json()) as {
      data: {
        replacedPreviousBuild: boolean;
        settings: {
          appBuildFileName: string;
          appBuildOriginalName: string;
          appBuildVersion: string;
          appBuildSizeBytes: number;
          appBuildAvailable: boolean;
        };
      };
    };
    const storedBuild2 = upload2Json.data.settings.appBuildFileName;
    assert.equal(upload2Json.data.replacedPreviousBuild, true);
    assert.notEqual(storedBuild2, storedBuild1);
    assert.equal(
      fs.existsSync(path.join(APP_BUILDS_DIR, storedBuild1)),
      false,
      "Old build file MUST be deleted from filesystem when new build is uploaded"
    );
    assert.deepEqual(listFilesInAppBuildsDir(), [storedBuild2]);

    // Verify public metadata + footer download now serve Build #2
    const [pub2Res, meta2Res, download2Res] = await Promise.all([
      fetch(`${baseUrl}/api/website/public`),
      fetch(`${baseUrl}/api/website/app-build`),
      fetch(`${baseUrl}/api/website/app-download`),
    ]);
    assert.equal(pub2Res.status, 200);
    assert.equal(meta2Res.status, 200);
    assert.equal(download2Res.status, 200);
    const meta2 = (await meta2Res.json()) as {
      data: { available: boolean; version: string; fileName: string };
    };
    assert.equal(meta2.data.available, true);
    assert.equal(meta2.data.version, "2.0.0");
    assert.equal(meta2.data.fileName, "moffin-v2.0.0.apk");
    const downloaded2Bytes = Buffer.from(await download2Res.arrayBuffer());
    assert.equal(downloaded2Bytes.equals(build2Bytes), true);

    // 6. Empty 0-byte upload rejected without deleting active Build #2
    const emptyForm = new FormData();
    emptyForm.append(
      "appBuild",
      new Blob([], { type: "application/vnd.android.package-archive" }),
      "empty.apk"
    );
    const emptyRes = await fetch(`${baseUrl}/api/admin/website/app-build`, {
      method: "POST",
      headers: { Authorization: `Bearer ${superToken}` },
      body: emptyForm,
    });
    assert.equal(emptyRes.status, 400);
    assert.deepEqual(listFilesInAppBuildsDir(), [storedBuild2]);

    // 7. Delete active build removes file from disk & returns 404 on download
    const delRes = await fetch(`${baseUrl}/api/admin/website/app-build`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.equal(delRes.status, 200);
    assert.deepEqual(listFilesInAppBuildsDir(), []);

    const postDelDownload = await fetch(`${baseUrl}/api/website/app-download`);
    assert.equal(postDelDownload.status, 404);

    console.log(
      "App build upload, auto-delete-old-on-upload, RBAC & footer download tests passed!"
    );
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }

    // Remove test disk files & restore prior build if one existed
    for (const fileName of listFilesInAppBuildsDir()) {
      const target = resolveSafeAppBuildPath(fileName);
      if (target && fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }

    if (hadPreexistingSettings && preexistingSettingsBackup) {
      const prevFileName = preexistingSettingsBackup.appBuildFileName as
        | string
        | null;
      if (prevFileName && preexistingFileBackupBuffer) {
        const restorePath = resolveSafeAppBuildPath(prevFileName);
        if (restorePath) {
          fs.writeFileSync(restorePath, preexistingFileBackupBuffer);
        }
      }
      await prisma.websiteSettings.update({
        where: { id: "default" },
        data: {
          appBuildFileName:
            (preexistingSettingsBackup.appBuildFileName as string | null) ?? null,
          appBuildOriginalName:
            (preexistingSettingsBackup.appBuildOriginalName as string | null) ??
            null,
          appBuildVersion:
            (preexistingSettingsBackup.appBuildVersion as string | null) ?? null,
          appBuildSizeBytes:
            (preexistingSettingsBackup.appBuildSizeBytes as number | null) ??
            null,
          appBuildMimeType:
            (preexistingSettingsBackup.appBuildMimeType as string | null) ?? null,
          appBuildNotes:
            (preexistingSettingsBackup.appBuildNotes as string | null) ?? null,
          appBuildUploadedAt:
            (preexistingSettingsBackup.appBuildUploadedAt as Date | null) ?? null,
          updatedBy:
            (preexistingSettingsBackup.updatedBy as string | null) ?? null,
        },
      });
    }

    if (superAdminId || staffAdminId) {
      const adminIds = [superAdminId, staffAdminId].filter(
        (id): id is string => Boolean(id)
      );
      await prisma.auditLog.deleteMany({
        where: { actor: { in: adminIds } },
      });
      await prisma.adminAccount.deleteMany({
        where: { id: { in: adminIds } },
      });
    }

    await disconnectDatabase();
  }
};

runAppBuildLifecycleTests().catch((err) => {
  console.error("App build lifecycle test failed:", err);
  process.exit(1);
});

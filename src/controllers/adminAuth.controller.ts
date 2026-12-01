import type { CookieOptions, Response } from "express";
import { env } from "../config/env.js";
import * as adminAuthService from "../services/adminAuth.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAdminId, sendSuccess } from "../utils/controllerHelpers.js";

export const ADMIN_ACCESS_COOKIE = "moffin_admin_token";
export const ADMIN_REFRESH_COOKIE = "moffin_admin_refresh";

const buildCookieOptions = (maxAgeMs: number): CookieOptions => ({
  httpOnly: true,
  sameSite: "lax",
  secure: env.nodeEnv === "production",
  path: "/",
  maxAge: maxAgeMs,
});

const parseCookieValue = (cookieHeader: string | undefined, name: string): string | null => {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
};

const attachSessionCookies = (
  res: Response,
  accessToken: string,
  refreshToken: string,
  expiresInSeconds?: number
) => {
  const accessMs = Math.max(3600, Number(expiresInSeconds ?? 3600)) * 1000;
  res.cookie(ADMIN_ACCESS_COOKIE, accessToken, buildCookieOptions(accessMs));
  res.cookie(
    ADMIN_REFRESH_COOKIE,
    refreshToken,
    buildCookieOptions(30 * 24 * 60 * 60 * 1000)
  );
};

export const adminLogin = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await adminAuthService.loginSuperAdmin({
    email: body.email,
    password: body.password,
    ipAddress: req.ip ?? null,
  });

  attachSessionCookies(res, data.token, data.refreshToken, data.expiresIn);

  sendSuccess(res, 200, "SuperAdmin authenticated successfully", data);
});

export const adminRefresh = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const refreshToken =
    (typeof body.refreshToken === "string" && body.refreshToken.trim()) ||
    parseCookieValue(req.headers.cookie, ADMIN_REFRESH_COOKIE) ||
    "";

  const data = await adminAuthService.refreshSuperAdminSession(refreshToken);
  attachSessionCookies(res, data.token, data.refreshToken, data.expiresIn);

  sendSuccess(res, 200, "Session refreshed successfully", data);
});

export const adminLogout = asyncHandler(async (_req, res) => {
  res.clearCookie(ADMIN_ACCESS_COOKIE, { path: "/" });
  res.clearCookie(ADMIN_REFRESH_COOKIE, { path: "/" });
  sendSuccess(res, 200, "Logged out successfully", {});
});

export const getAdminProfile = asyncHandler(async (req, res) => {
  const adminId = requireAdminId(req);
  const admin = await adminAuthService.getAdminProfileById(adminId);
  sendSuccess(res, 200, "SuperAdmin profile retrieved successfully", { admin });
});

export const getDashboardSummary = asyncHandler(async (_req, res) => {
  const summary = await adminAuthService.getAdminDashboardSummary();
  sendSuccess(
    res,
    200,
    "Dashboard summary retrieved successfully",
    summary
  );
});

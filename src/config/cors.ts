import type { CookieOptions } from "express";
import { env } from "./env.js";

const DEFAULT_ORIGINS = [
  "https://www.mofinn.net",
  "https://mofinn.net",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3001",
];

const splitOriginList = (raw?: string): string[] =>
  String(raw ?? "")
    .split(",")
    .map((entry) => entry.trim().replace(/\/+$/, ""))
    .filter(Boolean);

export const buildAllowedOriginSet = (): Set<string> =>
  new Set([
    ...DEFAULT_ORIGINS,
    ...splitOriginList(process.env.ADMIN_WEB_URL),
    ...splitOriginList(process.env.CLIENT_URL),
    ...splitOriginList(process.env.CORS_ALLOWED_ORIGINS),
  ]);

export const isOriginAllowed = (
  origin: string | undefined,
  allowedOrigins: Set<string> = buildAllowedOriginSet()
): boolean => {
  if (!origin) return true;
  if (env.nodeEnv !== "production") return true;
  const normalized = origin.trim().replace(/\/+$/, "");
  return allowedOrigins.has(normalized);
};

export const buildSessionCookieOptions = (maxAgeMs?: number): CookieOptions => ({
  httpOnly: true,
  sameSite: env.nodeEnv === "production" ? "none" : "lax",
  secure: env.nodeEnv === "production",
  path: "/",
  ...(typeof maxAgeMs === "number" ? { maxAge: maxAgeMs } : {}),
});

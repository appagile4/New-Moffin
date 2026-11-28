import type { Vendor } from "@prisma/client";

export type SafeVendor = Omit<
  Vendor,
  "passwordHash" | "otpCodeHash" | "otpExpiresAt" | "otpAttempts" | "otpLastSentAt"
>;

export const sanitizeVendorRecord = <T extends Vendor>(
  vendor: T
): Omit<
  T,
  "passwordHash" | "otpCodeHash" | "otpExpiresAt" | "otpAttempts" | "otpLastSentAt"
> => {
  const {
    passwordHash: _passwordHash,
    otpCodeHash: _otpCodeHash,
    otpExpiresAt: _otpExpiresAt,
    otpAttempts: _otpAttempts,
    otpLastSentAt: _otpLastSentAt,
    ...safe
  } = vendor;
  return safe;
};

export const parsePaginationParams = (
  rawPage: unknown,
  rawLimit: unknown,
  defaultLimit = 10,
  maxLimit = 100
): { page: number; limit: number; skip: number } => {
  const pageNum = Math.max(1, Number.parseInt(String(rawPage ?? "1"), 10) || 1);
  const parsedLimit = Number.parseInt(String(rawLimit ?? defaultLimit), 10);
  const limit = Math.min(
    maxLimit,
    Math.max(1, Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : defaultLimit)
  );
  return {
    page: pageNum,
    limit,
    skip: (pageNum - 1) * limit,
  };
};

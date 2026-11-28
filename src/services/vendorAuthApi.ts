import { getApiBaseUrl } from "@/config/api";
import { appendProfilePhotoToFormData } from "@/utils/imagePickerHelper";

export interface VendorProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  localMobileNumber: string | null;
  countryCode: string | null;
  countryIso: string | null;
  countryName: string | null;
  whatsappNumber: string | null;
  localWhatsappNumber: string | null;
  whatsappCountryCode: string | null;
  whatsappCountryIso: string | null;
  telegramId: string | null;
  profilePhoto: string | null;
  document: string | null;
  verificationStatus: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
  isActive: boolean;
  isEmailVerified: boolean;
  emailVerifiedAt: string | null;
  currentTier: string;
  commissionMode: "AUTO" | "MANUAL";
  effectiveCommissionRate: number;
  createdAt: string;
  updatedAt: string;
}

export interface VendorAuthResponse {
  token: string;
  vendor: VendorProfile;
}

export interface VendorRegisterPendingResponse {
  requiresEmailVerification: true;
  email: string;
  vendor: VendorProfile;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

export interface ResendVendorOtpResponse {
  email: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

export interface VendorRegisterPayload {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  countryIso: string;
  countryCode: string;
  mobileNumber: string;
  whatsappCountryIso?: string;
  whatsappCountryCode?: string;
  whatsappNumber?: string;
  telegramId?: string;
}

export interface ProfilePhotoAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
}

export class ApiRequestError extends Error {
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data?: T;
}

export const parseApiResponse = async <T>(response: Response): Promise<T> => {
  const rawText = await response.text();
  let parsed: ApiEnvelope<T> | null = null;

  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as ApiEnvelope<T>;
    } catch {
      throw new ApiRequestError(
        `Unexpected server response (HTTP ${response.status})`,
        response.status
      );
    }
  }

  if (!response.ok || !parsed?.success || !parsed.data) {
    const details =
      parsed?.data && typeof parsed.data === "object"
        ? (parsed.data as Record<string, unknown>)
        : undefined;

    throw new ApiRequestError(
      parsed?.message || `Request failed with status ${response.status}`,
      response.status,
      details
    );
  }

  return parsed.data;
};

export const wrapNetworkCall = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        `Unable to reach Main Backend (${getApiBaseUrl()}). Make sure the server is running on your laptop.`
      );
    }
    throw error;
  }
};

export const loginVendorApi = async (credentials: {
  email: string;
  password: string;
}): Promise<VendorAuthResponse> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/vendors/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(credentials),
    });
    return parseApiResponse<VendorAuthResponse>(res);
  });
};

export const registerVendorApi = async (
  payload: VendorRegisterPayload,
  photo?: ProfilePhotoAsset | null
): Promise<VendorRegisterPendingResponse> => {
  return wrapNetworkCall(async () => {
    const endpoint = `${getApiBaseUrl()}/vendors/register`;

    if (photo?.uri) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (value !== undefined && value !== null && String(value).trim() !== "") {
          formData.append(key, String(value).trim());
        }
      });

      await appendProfilePhotoToFormData(formData, "profilePhoto", photo);

      const res = await fetch(endpoint, {
        method: "POST",
        body: formData,
      });
      return parseApiResponse<VendorRegisterPendingResponse>(res);
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    return parseApiResponse<VendorRegisterPendingResponse>(res);
  });
};

export const updateVendorProfilePhotoApi = async (
  token: string,
  photo: ProfilePhotoAsset
): Promise<VendorProfile> => {
  return wrapNetworkCall(async () => {
    const formData = new FormData();
    await appendProfilePhotoToFormData(formData, "profilePhoto", photo);

    const res = await fetch(`${getApiBaseUrl()}/vendors/me/profile-photo`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });
    const data = await parseApiResponse<{
      vendor: VendorProfile;
      profilePhoto?: string | null;
    }>(res);
    return data.vendor;
  });
};

export const verifyVendorOtpApi = async (payload: {
  email: string;
  otp: string;
}): Promise<VendorAuthResponse> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/vendors/verify-otp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    return parseApiResponse<VendorAuthResponse>(res);
  });
};

export const resendVendorOtpApi = async (payload: {
  email: string;
}): Promise<ResendVendorOtpResponse> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/vendors/resend-otp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    return parseApiResponse<ResendVendorOtpResponse>(res);
  });
};

export const requestVendorLoginOtpApi = async (payload: {
  email: string;
}): Promise<ResendVendorOtpResponse> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/vendors/login-otp/request`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    return parseApiResponse<ResendVendorOtpResponse>(res);
  });
};

export const verifyVendorLoginOtpApi = async (payload: {
  email: string;
  otp: string;
}): Promise<VendorAuthResponse> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/vendors/login-otp/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    return parseApiResponse<VendorAuthResponse>(res);
  });
};

export const fetchVendorProfileApi = async (
  token: string
): Promise<VendorProfile> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/vendors/me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await parseApiResponse<{ vendor: VendorProfile }>(res);
    return data.vendor;
  });
};

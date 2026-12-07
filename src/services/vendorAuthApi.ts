import { Platform } from "react-native";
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
  silverVAchievementCount?: number;
  requiredSilverVAchievements?: number;
  isWithdrawalEligible?: boolean;
  withdrawalUnlockedAt?: string | null;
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

const parseRawApiEnvelope = <T>(statusCode: number, rawText: string): T => {
  let parsed: ApiEnvelope<T> | null = null;

  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as ApiEnvelope<T>;
    } catch {
      throw new ApiRequestError(
        `Unexpected server response (HTTP ${statusCode})`,
        statusCode
      );
    }
  }

  if (statusCode < 200 || statusCode >= 300 || !parsed?.success || !parsed.data) {
    const details =
      parsed?.data && typeof parsed.data === "object"
        ? (parsed.data as Record<string, unknown>)
        : undefined;

    throw new ApiRequestError(
      parsed?.message || `Request failed with status ${statusCode}`,
      statusCode,
      details
    );
  }

  return parsed.data;
};

export const parseApiResponse = async <T>(response: Response): Promise<T> => {
  const rawText = await response.text();
  return parseRawApiEnvelope<T>(response.status, rawText);
};

export const sendMultipartRequest = async <T>({
  endpoint,
  method = "POST",
  token,
  formData,
}: {
  endpoint: string;
  method?: "POST" | "PUT" | "PATCH";
  token?: string;
  formData: FormData;
}): Promise<T> => {
  if (Platform.OS === "web") {
    const res = await fetch(endpoint, {
      method,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      body: formData,
    });
    return parseApiResponse<T>(res);
  }

  const { status, responseText } = await new Promise<{
    status: number;
    responseText: string;
  }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, endpoint);
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }
    xhr.setRequestHeader("Accept", "application/json");
    xhr.onload = () => {
      resolve({
        status: xhr.status,
        responseText:
          typeof xhr.responseText === "string" ? xhr.responseText : "",
      });
    };
    xhr.onerror = () => {
      reject(new TypeError("Network request failed during file upload"));
    };
    xhr.ontimeout = () => {
      reject(new TypeError("File upload request timed out"));
    };
    xhr.send(formData);
  });

  return parseRawApiEnvelope<T>(status, responseText);
};

export const wrapNetworkCall = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof TypeError) {
      const baseUrl = getApiBaseUrl();
      const isLocalTarget =
        /^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.|10\.|172\.)/i.test(
          baseUrl
        );
      throw new Error(
        isLocalTarget
          ? `Unable to reach Mofinn Backend (${baseUrl}). Make sure the local server is running.`
          : `Unable to reach Mofinn server (${baseUrl}). Please check your internet connection and try again.`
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

      return sendMultipartRequest<VendorRegisterPendingResponse>({
        endpoint,
        method: "POST",
        formData,
      });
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

    const data = await sendMultipartRequest<{
      vendor: VendorProfile;
      profilePhoto?: string | null;
    }>({
      endpoint: `${getApiBaseUrl()}/vendors/me/profile-photo`,
      method: "PATCH",
      token,
      formData,
    });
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

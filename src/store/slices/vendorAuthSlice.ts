import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createAsyncThunk,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import {
  ApiRequestError,
  fetchVendorProfileApi,
  loginVendorApi,
  registerVendorApi,
  requestVendorLoginOtpApi,
  resendVendorOtpApi,
  updateVendorProfilePhotoApi,
  verifyVendorLoginOtpApi,
  verifyVendorOtpApi,
  type ProfilePhotoAsset,
  type ResendVendorOtpResponse,
  type VendorAuthResponse,
  type VendorProfile,
  type VendorRegisterPayload,
  type VendorRegisterPendingResponse,
} from "@/services/vendorAuthApi";
import { unregisterCachedPushTokenOnSignOutAsync } from "@/services/pushNotifications";

const TOKEN_STORAGE_KEY = "@moffin_vendor_token";
const VENDOR_STORAGE_KEY = "@moffin_vendor_profile";

export type OtpPurpose = "verification" | "login";

export interface PendingEmailVerification {
  email: string;
  purpose: OtpPurpose;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
  requestedAt: number;
}

export interface VendorAuthState {
  token: string | null;
  vendor: VendorProfile | null;
  pendingVerification: PendingEmailVerification | null;
  isHydrating: boolean;
  isSubmitting: boolean;
  isResendingOtp: boolean;
  isRefreshing: boolean;
  isUploadingPhoto: boolean;
  error: string | null;
}

export interface VendorLoginArgs {
  email: string;
  password: string;
}

export interface VendorRegisterArgs {
  payload: VendorRegisterPayload;
  photo?: ProfilePhotoAsset | null;
}

export interface VerifyVendorOtpArgs {
  email: string;
  otp: string;
}

export interface ResendVendorOtpArgs {
  email: string;
}

interface HydratedSession {
  token: string | null;
  vendor: VendorProfile | null;
}

interface LoginRejectPayload {
  message: string;
  requiresEmailVerification?: boolean;
  email?: string;
}

interface RefreshRejectPayload {
  message: string;
  sessionInvalid: boolean;
}

const initialState: VendorAuthState = {
  token: null,
  vendor: null,
  pendingVerification: null,
  isHydrating: true,
  isSubmitting: false,
  isResendingOtp: false,
  isRefreshing: false,
  isUploadingPhoto: false,
  error: null,
};

const persistAuthSession = async (
  token: string,
  vendor: VendorProfile
): Promise<void> => {
  await AsyncStorage.multiSet([
    [TOKEN_STORAGE_KEY, token],
    [VENDOR_STORAGE_KEY, JSON.stringify(vendor)],
  ]);
};

const clearPersistedAuthSession = async (): Promise<void> => {
  await AsyncStorage.multiRemove([TOKEN_STORAGE_KEY, VENDOR_STORAGE_KEY]);
};

const parseCachedVendor = (raw: string | null): VendorProfile | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as VendorProfile;
  } catch {
    return null;
  }
};

const getErrorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

const isInvalidSessionError = (error: unknown): boolean =>
  error instanceof ApiRequestError &&
  (error.statusCode === 401 ||
    error.statusCode === 403 ||
    error.statusCode === 404);

/**
 * Restores the saved JWT and vendor snapshot from AsyncStorage on startup and
 * refreshes the profile from PostgreSQL via Main Backend when reachable.
 */
export const hydrateVendorSession = createAsyncThunk<HydratedSession>(
  "vendorAuth/hydrateSession",
  async () => {
    const [[, savedToken], [, savedVendorRaw]] = await AsyncStorage.multiGet([
      TOKEN_STORAGE_KEY,
      VENDOR_STORAGE_KEY,
    ]);

    if (!savedToken) {
      return { token: null, vendor: null };
    }

    const cachedVendor = parseCachedVendor(savedVendorRaw);

    try {
      const freshVendor = await fetchVendorProfileApi(savedToken);
      await AsyncStorage.setItem(
        VENDOR_STORAGE_KEY,
        JSON.stringify(freshVendor)
      );
      return { token: savedToken, vendor: freshVendor };
    } catch (error) {
      if (isInvalidSessionError(error)) {
        await clearPersistedAuthSession();
        return { token: null, vendor: null };
      }
      return { token: savedToken, vendor: cachedVendor };
    }
  }
);

const toLoginRejectPayload = (
  error: unknown,
  fallbackEmail: string,
  fallbackMessage: string
): LoginRejectPayload => {
  if (error instanceof ApiRequestError && error.details?.requiresEmailVerification) {
    return {
      message: error.message,
      requiresEmailVerification: true,
      email:
        typeof error.details.email === "string"
          ? error.details.email
          : fallbackEmail.trim().toLowerCase(),
    };
  }
  return {
    message: getErrorMessage(error, fallbackMessage),
  };
};

export const loginVendorThunk = createAsyncThunk<
  VendorAuthResponse,
  VendorLoginArgs,
  { rejectValue: LoginRejectPayload }
>("vendorAuth/login", async (credentials, { rejectWithValue }) => {
  try {
    const auth = await loginVendorApi(credentials);
    await persistAuthSession(auth.token, auth.vendor);
    return auth;
  } catch (error) {
    return rejectWithValue(
      toLoginRejectPayload(error, credentials.email, "Failed to sign in.")
    );
  }
});

export const requestLoginOtpThunk = createAsyncThunk<
  ResendVendorOtpResponse,
  ResendVendorOtpArgs,
  { rejectValue: LoginRejectPayload }
>("vendorAuth/requestLoginOtp", async (payload, { rejectWithValue }) => {
  try {
    return await requestVendorLoginOtpApi(payload);
  } catch (error) {
    return rejectWithValue(
      toLoginRejectPayload(
        error,
        payload.email,
        "Failed to send login OTP email."
      )
    );
  }
});

export const resendLoginOtpThunk = createAsyncThunk<
  ResendVendorOtpResponse,
  ResendVendorOtpArgs,
  { rejectValue: LoginRejectPayload }
>("vendorAuth/resendLoginOtp", async (payload, { rejectWithValue }) => {
  try {
    return await requestVendorLoginOtpApi(payload);
  } catch (error) {
    return rejectWithValue(
      toLoginRejectPayload(
        error,
        payload.email,
        "Failed to resend login OTP email."
      )
    );
  }
});

export const verifyLoginOtpThunk = createAsyncThunk<
  VendorAuthResponse,
  VerifyVendorOtpArgs,
  { rejectValue: string }
>("vendorAuth/verifyLoginOtp", async (payload, { rejectWithValue }) => {
  try {
    const auth = await verifyVendorLoginOtpApi(payload);
    await persistAuthSession(auth.token, auth.vendor);
    return auth;
  } catch (error) {
    return rejectWithValue(
      getErrorMessage(error, "Failed to verify login OTP code.")
    );
  }
});

export const registerVendorThunk = createAsyncThunk<
  VendorRegisterPendingResponse,
  VendorRegisterArgs,
  { rejectValue: string }
>("vendorAuth/register", async ({ payload, photo }, { rejectWithValue }) => {
  try {
    return await registerVendorApi(payload, photo);
  } catch (error) {
    return rejectWithValue(
      getErrorMessage(error, "Failed to register vendor.")
    );
  }
});

export const verifyVendorOtpThunk = createAsyncThunk<
  VendorAuthResponse,
  VerifyVendorOtpArgs,
  { rejectValue: string }
>("vendorAuth/verifyOtp", async (payload, { rejectWithValue }) => {
  try {
    const auth = await verifyVendorOtpApi(payload);
    await persistAuthSession(auth.token, auth.vendor);
    return auth;
  } catch (error) {
    return rejectWithValue(
      getErrorMessage(error, "Failed to verify OTP code.")
    );
  }
});

export const resendVendorOtpThunk = createAsyncThunk<
  ResendVendorOtpResponse,
  ResendVendorOtpArgs,
  { rejectValue: string }
>("vendorAuth/resendOtp", async (payload, { rejectWithValue }) => {
  try {
    return await resendVendorOtpApi(payload);
  } catch (error) {
    return rejectWithValue(
      getErrorMessage(error, "Failed to resend OTP email.")
    );
  }
});

export const refreshVendorProfileThunk = createAsyncThunk<
  VendorProfile,
  void,
  {
    state: { vendorAuth: VendorAuthState };
    rejectValue: RefreshRejectPayload;
  }
>("vendorAuth/refreshProfile", async (_, { getState, rejectWithValue }) => {
  const token = getState().vendorAuth.token;
  if (!token) {
    return rejectWithValue({
      message: "No active vendor session.",
      sessionInvalid: true,
    });
  }

  try {
    const freshVendor = await fetchVendorProfileApi(token);
    await AsyncStorage.setItem(
      VENDOR_STORAGE_KEY,
      JSON.stringify(freshVendor)
    );
    return freshVendor;
  } catch (error) {
    const sessionInvalid = isInvalidSessionError(error);
    if (sessionInvalid) {
      await clearPersistedAuthSession();
    }
    return rejectWithValue({
      message: getErrorMessage(error, "Failed to refresh vendor profile."),
      sessionInvalid,
    });
  }
});

export const updateVendorProfilePhotoThunk = createAsyncThunk<
  VendorProfile,
  ProfilePhotoAsset,
  {
    state: { vendorAuth: VendorAuthState };
    rejectValue: RefreshRejectPayload;
  }
>("vendorAuth/updateProfilePhoto", async (photo, { getState, rejectWithValue }) => {
  const token = getState().vendorAuth.token;
  if (!token) {
    return rejectWithValue({
      message: "No active vendor session.",
      sessionInvalid: true,
    });
  }

  try {
    const updatedVendor = await updateVendorProfilePhotoApi(token, photo);
    await AsyncStorage.setItem(
      VENDOR_STORAGE_KEY,
      JSON.stringify(updatedVendor)
    );
    return updatedVendor;
  } catch (error) {
    const sessionInvalid = isInvalidSessionError(error);
    if (sessionInvalid) {
      await clearPersistedAuthSession();
    }
    return rejectWithValue({
      message: getErrorMessage(error, "Failed to upload profile photo."),
      sessionInvalid,
    });
  }
});

export const signOutVendorThunk = createAsyncThunk<
  void,
  void,
  { state: { vendorAuth: VendorAuthState } }
>("vendorAuth/signOut", async (_, { getState }) => {
  const token = getState().vendorAuth.token;
  await unregisterCachedPushTokenOnSignOutAsync(token);
  await clearPersistedAuthSession();
});

const handleSubmitPending = (state: VendorAuthState) => {
  state.isSubmitting = true;
  state.error = null;
};

const handleAuthSuccessFulfilled = (
  state: VendorAuthState,
  action: PayloadAction<VendorAuthResponse>
) => {
  state.isSubmitting = false;
  state.token = action.payload.token;
  state.vendor = action.payload.vendor;
  state.pendingVerification = null;
  state.error = null;
};

const vendorAuthSlice = createSlice({
  name: "vendorAuth",
  initialState,
  reducers: {
    clearAuthError: (state) => {
      state.error = null;
    },
    clearPendingVerification: (state) => {
      state.pendingVerification = null;
      state.error = null;
    },
    syncVendorProfileLocally: (state, action: PayloadAction<VendorProfile>) => {
      state.vendor = action.payload;
      void AsyncStorage.setItem(
        VENDOR_STORAGE_KEY,
        JSON.stringify(action.payload)
      );
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateVendorSession.pending, (state) => {
        state.isHydrating = true;
      })
      .addCase(hydrateVendorSession.fulfilled, (state, action) => {
        state.token = action.payload.token;
        state.vendor = action.payload.vendor;
        state.isHydrating = false;
      })
      .addCase(hydrateVendorSession.rejected, (state) => {
        state.isHydrating = false;
      })
      .addCase(loginVendorThunk.pending, (state) => {
        state.isSubmitting = true;
        state.error = null;
        state.pendingVerification = null;
      })
      .addCase(loginVendorThunk.fulfilled, handleAuthSuccessFulfilled)
      .addCase(loginVendorThunk.rejected, (state, action) => {
        state.isSubmitting = false;
        state.error =
          action.payload?.message ??
          action.error.message ??
          "Failed to sign in.";
        if (action.payload?.requiresEmailVerification && action.payload.email) {
          state.pendingVerification = {
            email: action.payload.email,
            purpose: "verification",
            expiresInSeconds: 600,
            resendCooldownSeconds: 45,
            requestedAt: 0,
          };
        }
      })
      .addCase(requestLoginOtpThunk.pending, (state) => {
        state.isSubmitting = true;
        state.error = null;
        state.pendingVerification = null;
      })
      .addCase(requestLoginOtpThunk.fulfilled, (state, action) => {
        state.isSubmitting = false;
        state.error = null;
        state.pendingVerification = {
          email: action.payload.email,
          purpose: "login",
          expiresInSeconds: action.payload.expiresInSeconds,
          resendCooldownSeconds: action.payload.resendCooldownSeconds,
          requestedAt: Date.now(),
        };
      })
      .addCase(requestLoginOtpThunk.rejected, (state, action) => {
        state.isSubmitting = false;
        state.error =
          action.payload?.message ??
          action.error.message ??
          "Failed to send login OTP email.";
        if (action.payload?.requiresEmailVerification && action.payload.email) {
          state.pendingVerification = {
            email: action.payload.email,
            purpose: "verification",
            expiresInSeconds: 600,
            resendCooldownSeconds: 45,
            requestedAt: 0,
          };
        }
      })
      .addCase(resendLoginOtpThunk.pending, (state) => {
        state.isResendingOtp = true;
        state.error = null;
      })
      .addCase(resendLoginOtpThunk.fulfilled, (state, action) => {
        state.isResendingOtp = false;
        state.error = null;
        state.pendingVerification = {
          email: action.payload.email,
          purpose: "login",
          expiresInSeconds: action.payload.expiresInSeconds,
          resendCooldownSeconds: action.payload.resendCooldownSeconds,
          requestedAt: Date.now(),
        };
      })
      .addCase(resendLoginOtpThunk.rejected, (state, action) => {
        state.isResendingOtp = false;
        state.error =
          action.payload?.message ??
          action.error.message ??
          "Failed to resend login OTP email.";
      })
      .addCase(verifyLoginOtpThunk.pending, handleSubmitPending)
      .addCase(verifyLoginOtpThunk.fulfilled, handleAuthSuccessFulfilled)
      .addCase(verifyLoginOtpThunk.rejected, (state, action) => {
        state.isSubmitting = false;
        state.error =
          action.payload ??
          action.error.message ??
          "Failed to verify login OTP code.";
      })
      .addCase(registerVendorThunk.pending, handleSubmitPending)
      .addCase(registerVendorThunk.fulfilled, (state, action) => {
        state.isSubmitting = false;
        state.error = null;
        state.pendingVerification = {
          email: action.payload.email,
          purpose: "verification",
          expiresInSeconds: action.payload.expiresInSeconds,
          resendCooldownSeconds: action.payload.resendCooldownSeconds,
          requestedAt: Date.now(),
        };
      })
      .addCase(registerVendorThunk.rejected, (state, action) => {
        state.isSubmitting = false;
        state.error =
          action.payload ??
          action.error.message ??
          "Failed to register vendor.";
      })
      .addCase(verifyVendorOtpThunk.pending, handleSubmitPending)
      .addCase(verifyVendorOtpThunk.fulfilled, handleAuthSuccessFulfilled)
      .addCase(verifyVendorOtpThunk.rejected, (state, action) => {
        state.isSubmitting = false;
        state.error =
          action.payload ??
          action.error.message ??
          "Failed to verify OTP code.";
      })
      .addCase(resendVendorOtpThunk.pending, (state) => {
        state.isResendingOtp = true;
        state.error = null;
      })
      .addCase(resendVendorOtpThunk.fulfilled, (state, action) => {
        state.isResendingOtp = false;
        state.error = null;
        state.pendingVerification = {
          email: action.payload.email,
          purpose: "verification",
          expiresInSeconds: action.payload.expiresInSeconds,
          resendCooldownSeconds: action.payload.resendCooldownSeconds,
          requestedAt: Date.now(),
        };
      })
      .addCase(resendVendorOtpThunk.rejected, (state, action) => {
        state.isResendingOtp = false;
        state.error =
          action.payload ??
          action.error.message ??
          "Failed to resend OTP email.";
      })
      .addCase(refreshVendorProfileThunk.pending, (state) => {
        state.isRefreshing = true;
        state.error = null;
      })
      .addCase(refreshVendorProfileThunk.fulfilled, (state, action) => {
        state.isRefreshing = false;
        state.vendor = action.payload;
        state.error = null;
      })
      .addCase(refreshVendorProfileThunk.rejected, (state, action) => {
        state.isRefreshing = false;
        if (action.payload?.sessionInvalid) {
          state.token = null;
          state.vendor = null;
        }
        state.error =
          action.payload?.message ??
          action.error.message ??
          "Failed to refresh vendor profile.";
      })
      .addCase(updateVendorProfilePhotoThunk.pending, (state) => {
        state.isUploadingPhoto = true;
        state.error = null;
      })
      .addCase(updateVendorProfilePhotoThunk.fulfilled, (state, action) => {
        state.isUploadingPhoto = false;
        state.vendor = action.payload;
        state.error = null;
      })
      .addCase(updateVendorProfilePhotoThunk.rejected, (state, action) => {
        state.isUploadingPhoto = false;
        if (action.payload?.sessionInvalid) {
          state.token = null;
          state.vendor = null;
        }
        state.error =
          action.payload?.message ??
          action.error.message ??
          "Failed to upload profile photo.";
      })
      .addCase(signOutVendorThunk.fulfilled, (state) => {
        state.token = null;
        state.vendor = null;
        state.pendingVerification = null;
        state.isSubmitting = false;
        state.isResendingOtp = false;
        state.isRefreshing = false;
        state.isUploadingPhoto = false;
        state.error = null;
      })
      .addCase(signOutVendorThunk.rejected, (state) => {
        state.token = null;
        state.vendor = null;
        state.pendingVerification = null;
        state.isSubmitting = false;
        state.isResendingOtp = false;
        state.isRefreshing = false;
        state.isUploadingPhoto = false;
      });
  },
});

export const {
  clearAuthError,
  clearPendingVerification,
  syncVendorProfileLocally,
} = vendorAuthSlice.actions;
export default vendorAuthSlice.reducer;

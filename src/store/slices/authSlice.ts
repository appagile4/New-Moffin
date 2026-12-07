import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest, setAccessToken } from "@/lib/apiClient";
import type { SuperAdminUser } from "@/types/api";

interface LoginResponse {
  token: string;
  refreshToken?: string;
  expiresIn?: number;
  admin: SuperAdminUser;
}

interface AuthState {
  admin: SuperAdminUser | null;
  initialized: boolean;
  isAuthenticated: boolean;
  loading: boolean;
  error: string | null;
}

const initialState: AuthState = {
  admin: null,
  initialized: false,
  isAuthenticated: false,
  loading: false,
  error: null,
};

export const loginSuperAdminThunk = createAsyncThunk(
  "auth/loginSuperAdmin",
  async (payload: { email: string; password: string }) => {
    const res = await apiRequest<LoginResponse>("/admin/login", {
      method: "POST",
      body: payload,
      skipRefresh: true,
    });
    setAccessToken(res.token);
    return res;
  }
);

export const hydrateSessionThunk = createAsyncThunk<
  SuperAdminUser,
  void,
  { state: { auth: AuthState } }
>(
  "auth/hydrateSession",
  async (_, { signal }) => {
    const res = await apiRequest<{ admin: SuperAdminUser }>("/admin/me", {
      signal,
    });
    return res.admin;
  },
  {
    condition: (_, { getState }) => {
      const { auth } = getState();
      return !auth.initialized && !auth.loading;
    },
  }
);

export const logoutThunk = createAsyncThunk("auth/logout", async () => {
  try {
    await apiRequest("/admin/logout", { method: "POST", skipRefresh: true });
  } finally {
    setAccessToken(null);
  }
});

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    clearAuthError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loginSuperAdminThunk.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(loginSuperAdminThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.admin = action.payload.admin;
        state.isAuthenticated = action.payload.admin?.role === "super_admin";
        state.initialized = true;
      })
      .addCase(loginSuperAdminThunk.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message || "Invalid email or password.";
      })
      .addCase(hydrateSessionThunk.pending, (state) => {
        state.loading = true;
      })
      .addCase(hydrateSessionThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.admin = action.payload;
        state.isAuthenticated = action.payload?.role === "super_admin";
        state.initialized = true;
      })
      .addCase(hydrateSessionThunk.rejected, (state) => {
        state.loading = false;
        state.admin = null;
        state.isAuthenticated = false;
        state.initialized = true;
      })
      .addCase(logoutThunk.fulfilled, (state) => {
        state.admin = null;
        state.isAuthenticated = false;
        state.initialized = true;
        state.error = null;
      });
  },
});

export const { clearAuthError } = authSlice.actions;
export default authSlice.reducer;

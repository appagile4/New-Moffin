import { configureStore } from "@reduxjs/toolkit";
import notificationsReducer from "./slices/notificationsSlice";
import vendorAuthReducer from "./slices/vendorAuthSlice";
import vendorPortalReducer from "./slices/vendorPortalSlice";
import vendorWalletReducer from "./slices/vendorWalletSlice";

export const store = configureStore({
  reducer: {
    notifications: notificationsReducer,
    vendorAuth: vendorAuthReducer,
    vendorWallet: vendorWalletReducer,
    vendorPortal: vendorPortalReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

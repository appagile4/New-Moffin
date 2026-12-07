import { configureStore } from "@reduxjs/toolkit";
import authReducer from "./slices/authSlice";
import dashboardReducer from "./slices/dashboardSlice";
import notificationsReducer from "./slices/notificationsSlice";
import ordersReducer from "./slices/ordersSlice";
import paymentsReducer from "./slices/paymentsSlice";
import reportsReducer from "./slices/reportsSlice";
import tiersReducer from "./slices/tiersSlice";
import usersReducer from "./slices/usersSlice";
import vendorsReducer from "./slices/vendorsSlice";

export const store = configureStore({
  reducer: {
    auth: authReducer,
    dashboard: dashboardReducer,
    notifications: notificationsReducer,
    vendors: vendorsReducer,
    users: usersReducer,
    orders: ordersReducer,
    payments: paymentsReducer,
    tiers: tiersReducer,
    reports: reportsReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
      immutableCheck: false,
    }),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Provider } from "react-redux";
import { PushNotificationBridge } from "@/components/notifications/PushNotificationBridge";
import { VendorRealtimeBridge } from "@/components/vendor/VendorRealtimeBridge";
import { store } from "@/store";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { hydrateNotificationsPrefThunk } from "@/store/slices/notificationsSlice";
import { hydrateVendorSession } from "@/store/slices/vendorAuthSlice";
import { hydratePortalCacheThunk } from "@/store/slices/vendorPortalSlice";
import { hydrateCurrencyPreferencesThunk } from "@/store/slices/vendorWalletSlice";

function RootLayoutNav() {
  const dispatch = useAppDispatch();
  const vendor = useAppSelector((state) => state.vendorAuth.vendor);

  useEffect(() => {
    void dispatch(hydrateVendorSession());
    void dispatch(hydrateNotificationsPrefThunk());
  }, [dispatch]);

  useEffect(() => {
    void dispatch(hydrateCurrencyPreferencesThunk(vendor ?? null));
    if (vendor?.id) {
      void dispatch(hydratePortalCacheThunk(vendor.id));
    }
  }, [dispatch, vendor]);

  return (
    <>
      <VendorRealtimeBridge />
      <PushNotificationBridge />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Provider store={store}>
        <RootLayoutNav />
      </Provider>
    </SafeAreaProvider>
  );
}

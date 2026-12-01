import { Stack } from "expo-router";
import { useEffect } from "react";
import { Provider } from "react-redux";
import { PushNotificationBridge } from "@/components/notifications/PushNotificationBridge";
import { VendorRealtimeBridge } from "@/components/vendor/VendorRealtimeBridge";
import { store } from "@/store";
import { useAppDispatch } from "@/store/hooks";
import { hydrateVendorSession } from "@/store/slices/vendorAuthSlice";

function RootLayoutNav() {
  const dispatch = useAppDispatch();

  useEffect(() => {
    void dispatch(hydrateVendorSession());
  }, [dispatch]);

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
    <Provider store={store}>
      <RootLayoutNav />
    </Provider>
  );
}

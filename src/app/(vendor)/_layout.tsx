import { Tabs } from "expo-router";
import { VendorTabBar } from "@/components/vendor/VendorTabBar";

export default function VendorLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <VendorTabBar {...props} />}
    >
      <Tabs.Screen name="dashboard" options={{ title: "Home" }} />
      <Tabs.Screen name="commission" options={{ title: "Commission" }} />
      <Tabs.Screen name="statement" options={{ title: "Statement" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
    </Tabs>
  );
}

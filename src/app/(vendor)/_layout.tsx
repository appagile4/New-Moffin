import { Tabs } from "expo-router";
import React, { useCallback } from "react";
import { VendorTabBar } from "@/components/vendor/VendorTabBar";

type TabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>
>[0];

export default function VendorLayout() {
  const renderTabBar = useCallback(
    (props: TabBarProps) => <VendorTabBar {...props} />,
    []
  );

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
      }}
      tabBar={renderTabBar}
    >
      <Tabs.Screen name="dashboard" options={{ title: "Home" }} />
      <Tabs.Screen name="commission" options={{ title: "Commission" }} />
      <Tabs.Screen name="statement" options={{ title: "Statement" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
    </Tabs>
  );
}

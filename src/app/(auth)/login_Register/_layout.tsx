import { Stack } from "expo-router";

export default function VendorAuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }} />
    // <NativeTabs>
    //   <NativeTabs.Trigger name="vendorlogin">
    //     <NativeTabs.Trigger.Label>Vendor</NativeTabs.Trigger.Label>
    //     <NativeTabs.Trigger.Icon sf="storefront.fill" md="storefront" />
    //   </NativeTabs.Trigger>

    //   {/* <NativeTabs.Trigger name="adminlogin">
    //     <NativeTabs.Trigger.Label>Admin</NativeTabs.Trigger.Label>
    //     <NativeTabs.Trigger.Icon
    //       sf="person.badge.shield.checkmark.fill"
    //       md="admin_panel_settings"
    //     />
    //   </NativeTabs.Trigger> */}
    // </NativeTabs>
  );
}

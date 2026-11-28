import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAppSelector } from "@/store/hooks";
import AnimatedLogo from "../components/AnimatedLogo";

export default function Index() {
  const { token, vendor, isHydrating } = useAppSelector(
    (state) => state.vendorAuth
  );
  const [splashElapsed, setSplashElapsed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSplashElapsed(true);
    }, 4000);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!splashElapsed || isHydrating) return;

    if (token && vendor) {
      router.replace("/(vendor)/dashboard");
    } else {
      router.replace("/(auth)/login_Register/vendorlogin");
    }
  }, [splashElapsed, isHydrating, token, vendor]);

  return (
    <View style={styles.container}>
      <AnimatedLogo width={450} height={450} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
  },
});

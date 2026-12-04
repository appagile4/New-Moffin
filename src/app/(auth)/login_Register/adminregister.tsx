import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { getBottomSafePadding } from "@/utils/layout";

export default function AdminRegisterNotice() {
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: getBottomSafePadding(insets) },
        ]}
      >
        <View style={styles.card}>
          <Ionicons name="lock-closed-outline" size={34} color="#2621F3" />
          <Text style={styles.title}>Restricted Administrator Access</Text>
          <Text style={styles.subtitle}>
            Public administrator registration is disabled for security.
            Please register or sign in as a Verified Vendor Partner.
          </Text>
          <Pressable
            style={styles.button}
            onPress={() => router.replace("/(auth)/login_Register/vendorregister")}
          >
            <Text style={styles.buttonText}>Go to Vendor Registration</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F9FAFB" },
  content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 22 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 24,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    alignItems: "center",
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: "700", color: "#0F172A", textAlign: "center" },
  subtitle: { fontSize: 13.5, color: "#4B5563", textAlign: "center", lineHeight: 20 },
  button: {
    marginTop: 8,
    backgroundColor: "#2621F3",
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    width: "100%",
    alignItems: "center",
  },
  buttonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
});

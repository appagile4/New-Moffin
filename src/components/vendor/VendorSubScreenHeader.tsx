import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

interface VendorSubScreenHeaderProps {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
}

export const VendorSubScreenHeader: React.FC<VendorSubScreenHeaderProps> = ({
  title,
  subtitle,
  rightSlot,
}) => {
  const lastBackTapRef = useRef(0);

  const handleBack = () => {
    const now = Date.now();
    if (now - lastBackTapRef.current < 350) return;
    lastBackTapRef.current = now;

    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(vendor)/dashboard");
    }
  };

  return (
    <View style={styles.row}>
      <Pressable
        style={styles.backBtn}
        onPress={handleBack}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <Ionicons name="arrow-back" size={20} color="#111827" />
      </Pressable>
      <View style={styles.textCol}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {rightSlot ?? null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    justifyContent: "center",
    alignItems: "center",
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    color: "#111827",
  },
  subtitle: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 1,
  },
});

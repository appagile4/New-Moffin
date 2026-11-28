import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import type { Tabs } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type TabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>
>[0];

interface TabVisualMeta {
  label: string;
  renderIcon: (color: string) => React.ReactNode;
}

const TAB_VISUALS: Record<string, TabVisualMeta> = {
  dashboard: {
    label: "Home",
    renderIcon: (color) => (
      <Ionicons name="home-outline" size={21} color={color} />
    ),
  },
  commission: {
    label: "Commission",
    renderIcon: (color) => (
      <MaterialCommunityIcons
        name="percent-box-outline"
        size={21}
        color={color}
      />
    ),
  },
  statement: {
    label: "Statement",
    renderIcon: (color) => (
      <MaterialCommunityIcons
        name="text-box-outline"
        size={21}
        color={color}
      />
    ),
  },
  profile: {
    label: "Profile",
    renderIcon: (color) => (
      <MaterialCommunityIcons name="incognito" size={22} color={color} />
    ),
  },
};

export const VendorTabBar: React.FC<TabBarProps> = ({
  state,
  emitter,
  navigateToTab,
  insets,
}) => {
  return (
    <View
      style={[
        styles.barContainer,
        { paddingBottom: Math.max(insets.bottom, 10) },
      ]}
    >
      {state.routes.map((route, index) => {
        const meta = TAB_VISUALS[route.name];
        if (!meta) return null;

        const isFocused = state.index === index;

        const onPress = () => {
          const event = emitter.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        };

        const iconColor = isFocused ? "#FFFFFF" : "#374151";

        return (
          <Pressable
            key={route.key}
            style={styles.tabTouch}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityState={isFocused ? { selected: true } : {}}
            accessibilityLabel={meta.label}
          >
            <View
              style={[
                styles.pillWrap,
                isFocused ? styles.pillWrapActive : null,
              ]}
            >
              {meta.renderIcon(iconColor)}
              <Text
                style={[styles.tabLabel, isFocused ? styles.tabLabelActive : null]}
                numberOfLines={1}
              >
                {meta.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  barContainer: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
    paddingTop: 8,
    paddingHorizontal: 14,
    justifyContent: "space-between",
    alignItems: "center",
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -2 },
    elevation: 6,
  },
  tabTouch: {
    flex: 1,
    alignItems: "center",
  },
  pillWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 14,
    minWidth: 74,
    gap: 3,
  },
  pillWrapActive: {
    backgroundColor: "#2621F3",
    shadowColor: "#2621F3",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#6B7280",
  },
  tabLabelActive: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
});

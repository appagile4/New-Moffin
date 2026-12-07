import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import type { Tabs } from "expo-router";
import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  Animated,
  Dimensions,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";

type TabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>
>[0];

interface TabVisualMeta {
  label: string;
  renderIcon: (color: string, focused?: boolean) => React.ReactNode;
}

const TAB_VISUALS: Record<string, TabVisualMeta> = {
  dashboard: {
    label: "Home",
    renderIcon: (color, focused = false) => (
      <Ionicons
        name={focused && Platform.OS === "android" ? "home" : "home-outline"}
        size={21}
        color={color}
      />
    ),
  },
  commission: {
    label: "Commission",
    renderIcon: (color, focused = false) => (
      <MaterialCommunityIcons
        name={
          focused && Platform.OS === "android"
            ? "percent-box"
            : "percent-box-outline"
        }
        size={21}
        color={color}
      />
    ),
  },
  statement: {
    label: "Statement",
    renderIcon: (color, focused = false) => (
      <MaterialCommunityIcons
        name={
          focused && Platform.OS === "android"
            ? "text-box"
            : "text-box-outline"
        }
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

const ANDROID_TOP_OVERHANG = 22;
const ANDROID_DECK_HEIGHT = 64;
const ANDROID_BAR_PADDING_H = 12;
const ANDROID_ORB_CANVAS = 56;
const ANDROID_ORB_RADIUS = 22;

interface AndroidTabItemProps {
  label: string;
  isFocused: boolean;
  onPress: () => void;
  renderIcon: (color: string, focused?: boolean) => React.ReactNode;
}

const AndroidAnimatedTabItem: React.FC<AndroidTabItemProps> = memo(
  ({ label, isFocused, onPress, renderIcon }) => {
    const [focusAnim] = useState(() => new Animated.Value(isFocused ? 1 : 0));

    useEffect(() => {
      Animated.spring(focusAnim, {
        toValue: isFocused ? 1 : 0,
        useNativeDriver: true,
        damping: 16,
        stiffness: 185,
        mass: 0.85,
      }).start();
    }, [focusAnim, isFocused]);

    const { iconTranslateY, iconScale, labelTranslateY, labelOpacity } =
      useMemo(
        () => ({
          iconTranslateY: focusAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0, -12],
          }),
          iconScale: focusAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0.96, 1.08],
          }),
          labelTranslateY: focusAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0, -1.5],
          }),
          labelOpacity: focusAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0.78, 1],
          }),
        }),
        [focusAnim]
      );

  return (
    <Pressable
      style={styles.androidTabTouch}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={label}
    >
      <View style={styles.androidTabInner}>
        <Animated.View
          style={[
            styles.androidIconSlot,
            {
              transform: [
                { translateY: iconTranslateY },
                { scale: iconScale },
              ],
            },
          ]}
        >
          {renderIcon(isFocused ? "#FFFFFF" : "#64748B", isFocused)}
        </Animated.View>

        <Animated.Text
          style={[
            styles.androidTabLabel,
            isFocused ? styles.androidTabLabelActive : null,
            {
              opacity: labelOpacity,
              transform: [{ translateY: labelTranslateY }],
            },
          ]}
          numberOfLines={1}
        >
          {label}
        </Animated.Text>
      </View>
    </Pressable>
    );
  }
);
AndroidAnimatedTabItem.displayName = "AndroidAnimatedTabItem";

const buildCurvedDeckPaths = (width: number, totalHeight: number) => {
  const svgWidth = Math.max(width * 2, 2);
  const cx = svgWidth / 2;
  const yTop = 3;
  const yDip = 33;

  const contourPath = [
    `M 0 ${yTop}`,
    `L ${cx - 48} ${yTop}`,
    `C ${cx - 28} ${yTop}, ${cx - 24} ${yDip}, ${cx} ${yDip}`,
    `C ${cx + 24} ${yDip}, ${cx + 28} ${yTop}, ${cx + 48} ${yTop}`,
    `L ${svgWidth} ${yTop}`,
  ].join(" ");

  const fillPath = `${contourPath} L ${svgWidth} ${totalHeight} L 0 ${totalHeight} Z`;

  return { svgWidth, contourPath, fillPath };
};

const AndroidCurvedVendorTabBar: React.FC<TabBarProps> = memo(
  ({ state, emitter, navigateToTab, insets }) => {
    const { routes } = state;
    const visibleRoutes = useMemo(
      () =>
        routes
          .map((route, originalIndex) => ({
            route,
            originalIndex,
            meta: TAB_VISUALS[route.name],
          }))
          .filter(
            (
              entry
            ): entry is {
              route: TabBarProps["state"]["routes"][number];
              originalIndex: number;
              meta: TabVisualMeta;
            } => Boolean(entry.meta)
          ),
      [routes]
    );

    const activeVisibleIndex = Math.max(
      0,
      visibleRoutes.findIndex((item) => item.originalIndex === state.index)
    );

    const [barWidth, setBarWidth] = useState(
      () => Dimensions.get("window").width || 360
    );
    const [slideIndex] = useState(() => new Animated.Value(activeVisibleIndex));
    const [orbPulse] = useState(() => new Animated.Value(1));

    useEffect(() => {
      Animated.parallel([
        Animated.spring(slideIndex, {
          toValue: activeVisibleIndex,
          useNativeDriver: true,
          damping: 18,
          stiffness: 175,
          mass: 0.9,
        }),
        Animated.sequence([
          Animated.timing(orbPulse, {
            toValue: 0.92,
            duration: 85,
            useNativeDriver: true,
          }),
          Animated.spring(orbPulse, {
            toValue: 1,
            useNativeDriver: true,
            damping: 12,
            stiffness: 210,
          }),
        ]),
      ]).start();
    }, [activeVisibleIndex, orbPulse, slideIndex]);

    const handleLayout = useCallback(
      (event: LayoutChangeEvent) => {
        const nextWidth = Math.round(event.nativeEvent.layout.width);
        if (nextWidth > 0 && nextWidth !== barWidth) {
          setBarWidth(nextWidth);
        }
      },
      [barWidth]
    );

    const bottomPad = Math.max(insets.bottom, 10);
    const deckBodyHeight = ANDROID_DECK_HEIGHT + bottomPad;
    const totalOuterHeight = ANDROID_TOP_OVERHANG + deckBodyHeight;
    const tabCount = Math.max(visibleRoutes.length, 1);
    const slotWidth = Math.max(
      (barWidth - ANDROID_BAR_PADDING_H * 2) / tabCount,
      1
    );

    const { deckTranslateX, orbTranslateX } = useMemo(() => {
      const tabCenters = visibleRoutes.map(
        (_entry, idx) => ANDROID_BAR_PADDING_H + slotWidth * (idx + 0.5)
      );
      const inputRange =
        tabCenters.length >= 2
          ? tabCenters.map((_center, idx) => idx)
          : [0, 1];
      const deckOutputRange =
        tabCenters.length >= 2
          ? tabCenters.map((center) => center - barWidth)
          : [tabCenters[0] - barWidth, tabCenters[0] - barWidth];
      const orbOutputRange =
        tabCenters.length >= 2
          ? tabCenters.map((center) => center - ANDROID_ORB_CANVAS / 2)
          : [
              tabCenters[0] - ANDROID_ORB_CANVAS / 2,
              tabCenters[0] - ANDROID_ORB_CANVAS / 2,
            ];

      return {
        deckTranslateX: slideIndex.interpolate({
          inputRange,
          outputRange: deckOutputRange,
        }),
        orbTranslateX: slideIndex.interpolate({
          inputRange,
          outputRange: orbOutputRange,
        }),
      };
    }, [barWidth, slideIndex, slotWidth, visibleRoutes]);

    const { svgWidth, contourPath, fillPath } = useMemo(
      () => buildCurvedDeckPaths(barWidth, deckBodyHeight),
      [barWidth, deckBodyHeight]
    );

  return (
    <View
      style={[styles.androidRoot, { height: totalOuterHeight }]}
      onLayout={handleLayout}
      pointerEvents="box-none"
    >
      {/* Gently rounded top-corner deck containing smooth native-sliding SVG curve */}
      <View
        style={[
          styles.androidDeckClip,
          { top: ANDROID_TOP_OVERHANG, height: deckBodyHeight },
        ]}
        pointerEvents="none"
      >
        <Animated.View
          style={{
            width: svgWidth,
            height: deckBodyHeight,
            transform: [{ translateX: deckTranslateX }],
          }}
        >
          <Svg width={svgWidth} height={deckBodyHeight}>
            <Path
              d={contourPath}
              fill="none"
              stroke="rgba(15, 23, 42, 0.055)"
              strokeWidth={5}
            />
            <Path d={fillPath} fill="#FFFFFF" />
            <Path
              d={contourPath}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth={1.15}
            />
          </Svg>
        </Animated.View>
      </View>

      {/* Sliding active glowing gradient orb synced cleanly with the concave notch */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.androidOrbContainer,
          {
            transform: [
              { translateX: orbTranslateX },
              { scale: orbPulse },
            ],
          },
        ]}
      >
        <Svg width={ANDROID_ORB_CANVAS} height={ANDROID_ORB_CANVAS}>
          <Defs>
            <RadialGradient id="androidOrbGlow" cx="50%" cy="54%" r="50%">
              <Stop offset="55%" stopColor="#2621F3" stopOpacity="0.28" />
              <Stop offset="100%" stopColor="#2621F3" stopOpacity="0" />
            </RadialGradient>
            <LinearGradient
              id="androidTabOrbGrad"
              x1="0"
              y1="0"
              x2="1"
              y2="1"
            >
              <Stop offset="0" stopColor="#3B36FF" stopOpacity="1" />
              <Stop offset="0.55" stopColor="#2621F3" stopOpacity="1" />
              <Stop offset="1" stopColor="#4F2CEB" stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Circle
            cx={ANDROID_ORB_CANVAS / 2}
            cy={ANDROID_ORB_CANVAS / 2}
            r={ANDROID_ORB_CANVAS / 2}
            fill="url(#androidOrbGlow)"
          />
          <Circle
            cx={ANDROID_ORB_CANVAS / 2}
            cy={ANDROID_ORB_CANVAS / 2}
            r={ANDROID_ORB_RADIUS}
            fill="url(#androidTabOrbGrad)"
          />
          <Circle
            cx={ANDROID_ORB_CANVAS / 2}
            cy={ANDROID_ORB_CANVAS / 2}
            r={ANDROID_ORB_RADIUS - 0.6}
            fill="none"
            stroke="rgba(255, 255, 255, 0.28)"
            strokeWidth={1}
          />
        </Svg>
      </Animated.View>

      {/* Interactive Tab Triggers */}
      <View
        style={[
          styles.androidRow,
          { height: ANDROID_TOP_OVERHANG + ANDROID_DECK_HEIGHT },
        ]}
        pointerEvents="box-none"
      >
        {visibleRoutes.map(({ route, meta }) => {
          const isFocused = state.routes[state.index]?.key === route.key;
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

          return (
            <AndroidAnimatedTabItem
              key={route.key}
              label={meta.label}
              isFocused={isFocused}
              onPress={onPress}
              renderIcon={meta.renderIcon}
            />
          );
        })}
      </View>
    </View>
    );
  }
);
AndroidCurvedVendorTabBar.displayName = "AndroidCurvedVendorTabBar";

const DefaultVendorTabBar: React.FC<TabBarProps> = memo(
  ({ state, emitter, navigateToTab, insets }) => {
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
              {meta.renderIcon(iconColor, isFocused)}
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
  }
);
DefaultVendorTabBar.displayName = "DefaultVendorTabBar";

export const VendorTabBar: React.FC<TabBarProps> = memo((props) => {
  if (Platform.OS === "android") {
    return <AndroidCurvedVendorTabBar {...props} />;
  }
  return <DefaultVendorTabBar {...props} />;
});
VendorTabBar.displayName = "VendorTabBar";

const styles = StyleSheet.create({
  // Android-only curved & animated bar styles
  androidRoot: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "transparent",
  },
  androidDeckClip: {
    position: "absolute",
    left: 0,
    right: 0,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: "hidden",
    zIndex: 1,
  },
  androidOrbContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    width: ANDROID_ORB_CANVAS,
    height: ANDROID_ORB_CANVAS,
    zIndex: 2,
  },
  androidRow: {
    flexDirection: "row",
    paddingHorizontal: ANDROID_BAR_PADDING_H,
    alignItems: "flex-start",
    zIndex: 5,
  },
  androidTabTouch: {
    flex: 1,
    height: "100%",
    alignItems: "center",
  },
  androidTabInner: {
    alignItems: "center",
    width: "100%",
  },
  androidIconSlot: {
    marginTop: 29,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  androidTabLabel: {
    marginTop: 7,
    fontSize: 11,
    fontWeight: "600",
    color: "#64748B",
  },
  androidTabLabelActive: {
    color: "#2621F3",
    fontWeight: "700",
  },

  // iOS & default unchanged styles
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

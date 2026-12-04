import React, { useEffect, useState } from "react";
import { Animated, StyleProp, StyleSheet, View, ViewStyle } from "react-native";

interface SkeletonBoxProps {
  width?: number | `${number}%`;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Animated pulse placeholder primitive for Moffin vendor screens.
 */
export function SkeletonBox({
  width = "100%",
  height,
  borderRadius = 10,
  style,
}: SkeletonBoxProps) {
  const [opacity] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 720,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 720,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        styles.bone,
        {
          width,
          height,
          borderRadius,
          opacity,
        },
        style,
      ]}
    />
  );
}

export function DashboardSkeletonView() {
  return (
    <View style={styles.sectionGap}>
      <View style={styles.darkHeroSkeleton}>
        <View style={styles.rowBetween}>
          <SkeletonBox width={120} height={14} borderRadius={6} style={styles.darkBone} />
          <SkeletonBox width={90} height={24} borderRadius={999} style={styles.darkBone} />
        </View>
        <SkeletonBox width={180} height={34} borderRadius={10} style={[styles.darkBone, { marginTop: 14 }]} />
        <SkeletonBox width="75%" height={14} borderRadius={6} style={[styles.darkBone, { marginTop: 12 }]} />
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <SkeletonBox width="31%" height={56} borderRadius={12} />
          <SkeletonBox width="31%" height={56} borderRadius={12} />
          <SkeletonBox width="31%" height={56} borderRadius={12} />
        </View>
      </View>

      <View style={styles.rowBetween}>
        <SkeletonBox width="48%" height={54} borderRadius={14} />
        <SkeletonBox width="48%" height={54} borderRadius={14} />
      </View>

      <CardListSkeleton count={4} />
    </View>
  );
}

export function MetricsAndListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.sectionGap}>
      <View style={styles.rowBetween}>
        <View style={[styles.card, styles.halfCard]}>
          <SkeletonBox width={80} height={12} borderRadius={6} />
          <SkeletonBox width={110} height={22} borderRadius={8} style={{ marginTop: 10 }} />
          <SkeletonBox width={90} height={11} borderRadius={6} style={{ marginTop: 8 }} />
        </View>
        <View style={[styles.card, styles.halfCard]}>
          <SkeletonBox width={80} height={12} borderRadius={6} />
          <SkeletonBox width={110} height={22} borderRadius={8} style={{ marginTop: 10 }} />
          <SkeletonBox width={90} height={11} borderRadius={6} style={{ marginTop: 8 }} />
        </View>
      </View>
      <CardListSkeleton count={count} />
    </View>
  );
}

export function CardListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.sectionGap}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.card}>
          <View style={styles.rowBetween}>
            <SkeletonBox width="52%" height={15} borderRadius={6} />
            <SkeletonBox width={74} height={22} borderRadius={999} />
          </View>
          <SkeletonBox width="78%" height={12} borderRadius={6} style={{ marginTop: 10 }} />
          <View style={[styles.rowBetween, { marginTop: 12 }]}>
            <SkeletonBox width="35%" height={12} borderRadius={6} />
            <SkeletonBox width="26%" height={14} borderRadius={6} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function ProfileSkeletonView() {
  return (
    <View style={styles.sectionGap}>
      <View style={styles.card}>
        <View style={styles.rowGap}>
          <SkeletonBox width={58} height={58} borderRadius={29} />
          <View style={styles.flexOne}>
            <SkeletonBox width="62%" height={17} borderRadius={6} />
            <SkeletonBox width="45%" height={12} borderRadius={6} style={{ marginTop: 8 }} />
            <SkeletonBox width={92} height={22} borderRadius={999} style={{ marginTop: 10 }} />
          </View>
        </View>
      </View>
      <CardListSkeleton count={3} />
    </View>
  );
}

const styles = StyleSheet.create({
  bone: {
    backgroundColor: "#E2E8F0",
  },
  darkHeroSkeleton: {
    backgroundColor: "#1E1B4B",
    borderRadius: 20,
    padding: 18,
  },
  darkBone: {
    backgroundColor: "#312E81",
  },
  sectionGap: {
    gap: 12,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  rowGap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  flexOne: {
    flex: 1,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  halfCard: {
    flex: 1,
  },
});

import { FontAwesome5 } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  cycleCurrency,
  formatAmountForCurrency,
  formatSecondaryEquivalent,
} from "@/store/slices/vendorWalletSlice";

interface BalanceHeroCardProps {
  totalBalanceInr: number;
  variant?: "hero" | "compact";
}

const HERO_WALLET_IMAGE = require("@/assets/images/hero-wallet.png");

export const BalanceHeroCard: React.FC<BalanceHeroCardProps> = ({
  totalBalanceInr,
  variant = "hero",
}) => {
  const dispatch = useAppDispatch();
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const isHero = variant === "hero";

  return (
    <View style={[styles.cardContainer, isHero ? styles.heroHeight : styles.compactHeight]}>
      <Svg
        style={StyleSheet.absoluteFill}
        viewBox="0 0 360 175"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id="heroGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#2621F3" stopOpacity="1" />
            <Stop offset="0.58" stopColor="#2A24F4" stopOpacity="1" />
            <Stop offset="1" stopColor="#4328E8" stopOpacity="1" />
          </LinearGradient>
        </Defs>

        <Rect x="0" y="0" width="360" height="175" rx="18" fill="url(#heroGrad)" />

        {/* Subtle glowing geometric circles matching card background */}
        <Circle cx="36" cy="40" r="68" fill="#1D18D4" opacity="0.45" />
        <Circle cx="315" cy="24" r="56" fill="#5B4CF7" opacity="0.22" />

        {/* Sweeping neon-cyan wave highlight */}
        <Path
          d="M 18 175 C 95 112, 238 112, 360 155 L 360 175 Z"
          fill="#22D3EE"
          opacity="0.18"
        />
        <Path
          d="M 32 175 C 122 118, 226 124, 345 162"
          stroke="#22D3EE"
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.88"
        />
      </Svg>

      {isHero ? (
        <Image
          source={HERO_WALLET_IMAGE}
          style={styles.heroWalletImage}
          contentFit="contain"
          pointerEvents="none"
        />
      ) : null}

      <View style={styles.innerContent}>
        <View style={styles.topRow}>
          <Text style={styles.balanceLabel}>Total Balance</Text>
          <Pressable
            style={styles.currencyPill}
            onPress={() => dispatch(cycleCurrency())}
            hitSlop={8}
          >
            <FontAwesome5 name="coins" size={11} color="#FFFFFF" />
            <Text style={styles.currencyText}>{currency}</Text>
          </Pressable>
        </View>

        <View style={[styles.amountBlock, isHero ? styles.amountBlockHero : null]}>
          <Text
            style={isHero ? styles.balanceValueHero : styles.balanceValueCompact}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
            ellipsizeMode="tail"
          >
            {formatAmountForCurrency(totalBalanceInr, currency)}
          </Text>
          <Text
            style={styles.inrApprox}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatSecondaryEquivalent(totalBalanceInr, currency)}
          </Text>
        </View>

        {isHero ? (
          <Pressable
            style={styles.statementLinkWrap}
            onPress={() => router.navigate("/(vendor)/statement")}
            hitSlop={8}
          >
            <Text style={styles.statementLink}>Statement</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#2621F3",
    marginBottom: 16,
    position: "relative",
  },
  heroHeight: {
    minHeight: 166,
  },
  compactHeight: {
    minHeight: 112,
  },
  heroWalletImage: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 128,
    height: 114,
  },
  innerContent: {
    flex: 1,
    paddingHorizontal: 18,
    paddingVertical: 16,
    justifyContent: "space-between",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  balanceLabel: {
    fontSize: 13.5,
    fontWeight: "500",
    color: "rgba(255,255,255,0.88)",
  },
  currencyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.45)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  currencyText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  amountBlock: {
    marginTop: 6,
  },
  amountBlockHero: {
    paddingRight: 106,
  },
  balanceValueHero: {
    fontSize: 28,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.4,
  },
  balanceValueCompact: {
    fontSize: 26,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  inrApprox: {
    fontSize: 12.5,
    fontWeight: "500",
    color: "rgba(255,255,255,0.8)",
    marginTop: 2,
  },
  statementLinkWrap: {
    alignSelf: "flex-start",
    marginTop: 12,
  },
  statementLink: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#FFFFFF",
    textDecorationLine: "underline",
  },
});

import { getCurrencyInfo } from "@/constants/currencies";
import { Image } from "expo-image";
import { router } from "expo-router";
import React, { memo, useCallback, useMemo } from "react";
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
  formatAmountForCurrency,
  formatSecondaryEquivalent,
  setGlobalCurrencyThunk,
} from "@/store/slices/vendorWalletSlice";

interface BalanceHeroCardProps {
  totalBalanceInr: number;
  variant?: "hero" | "compact";
}

const HERO_WALLET_IMAGE = require("@/assets/images/hero-wallet.png");

export const BalanceHeroCard: React.FC<BalanceHeroCardProps> = memo(
  ({ totalBalanceInr, variant = "hero" }) => {
    const dispatch = useAppDispatch();
    const vendorId = useAppSelector((state) => state.vendorAuth.vendor?.id ?? null);
    const currency = useAppSelector((state) => state.vendorWallet.currency);
    const heroCurrencies = useAppSelector(
      (state) => state.vendorWallet.heroCurrencies
    );
    const isHero = variant === "hero";
    const activeCurrencyInfo = useMemo(
      () => getCurrencyInfo(currency),
      [currency]
    );
    const formattedBalance = useMemo(
      () => formatAmountForCurrency(totalBalanceInr, currency),
      [totalBalanceInr, currency]
    );
    const formattedSecondary = useMemo(
      () =>
        formatSecondaryEquivalent(totalBalanceInr, currency, heroCurrencies),
      [totalBalanceInr, currency, heroCurrencies]
    );

    const handleSelectCurrency = useCallback(
      (code: string) => {
        void dispatch(setGlobalCurrencyThunk({ vendorId, currency: code }));
      },
      [dispatch, vendorId]
    );

    const handleOpenStatement = useCallback(() => {
      router.navigate("/(vendor)/statement");
    }, []);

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
          <View style={styles.heroCurrencyGroup}>
            {!heroCurrencies.includes(currency) ? (
              <View style={[styles.heroChip, styles.heroChipActive]}>
                <Text style={[styles.heroChipText, styles.heroChipTextActive]}>
                  {activeCurrencyInfo.flag} {currency}
                </Text>
              </View>
            ) : null}
            <View style={styles.heroSwitcherTrack}>
              {heroCurrencies.map((code) => {
                const selected = code === currency;
                const info = getCurrencyInfo(code);
                return (
                  <Pressable
                    key={code}
                    style={[
                      styles.heroChip,
                      selected ? styles.heroChipActive : null,
                    ]}
                    onPress={() => handleSelectCurrency(code)}
                    hitSlop={4}
                  >
                    <Text
                      style={[
                        styles.heroChipText,
                        selected ? styles.heroChipTextActive : null,
                      ]}
                    >
                      {info.code}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        <View style={[styles.amountBlock, isHero ? styles.amountBlockHero : null]}>
          <Text
            style={isHero ? styles.balanceValueHero : styles.balanceValueCompact}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
            ellipsizeMode="tail"
          >
            {formattedBalance}
          </Text>
          <Text
            style={styles.inrApprox}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formattedSecondary}
          </Text>
        </View>

        {isHero ? (
          <Pressable
            style={styles.statementLinkWrap}
            onPress={handleOpenStatement}
            hitSlop={8}
          >
            <Text style={styles.statementLink}>Statement</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
    );
  }
);
BalanceHeroCard.displayName = "BalanceHeroCard";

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
  heroCurrencyGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  heroSwitcherTrack: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.32)",
    padding: 2,
    borderRadius: 999,
    gap: 2,
  },
  heroChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroChipActive: {
    backgroundColor: "#FFFFFF",
  },
  heroChipText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "rgba(255,255,255,0.88)",
  },
  heroChipTextActive: {
    color: "#2621F3",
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

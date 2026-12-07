import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { CurrencyPickerModal } from "@/components/settings/CurrencyPickerModal";
import { VendorSubScreenHeader } from "@/components/vendor/VendorSubScreenHeader";
import {
  ALL_CURRENCIES,
  formatAmountForCurrency,
  getCurrencyInfo,
  resolveVendorCountry,
} from "@/constants/currencies";
import { openAppNotificationSettingsAsync } from "@/services/pushNotifications";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setNotificationsEnabledThunk } from "@/store/slices/notificationsSlice";
import {
  resetCurrencyPreferencesThunk,
  setGlobalCurrencyThunk,
  setHeroCurrencySlotThunk,
} from "@/store/slices/vendorWalletSlice";
import { getBottomSafePadding } from "@/utils/layout";

type PickerTarget =
  | { kind: "global" }
  | { kind: "hero"; slotIndex: 0 | 1 | 2 }
  | null;

export default function VendorSettingsScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();

  const { vendor, token } = useAppSelector((state) => state.vendorAuth);
  const {
    currency,
    defaultCurrency,
    heroCurrencies,
    hasCustomCurrency,
    hasCustomHeroCurrencies,
  } = useAppSelector((state) => state.vendorWallet);
  const {
    notificationsEnabled,
    isTogglingNotifications,
    permissionState,
    expoPushToken,
    statusNote,
  } = useAppSelector((state) => state.notifications);

  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);

  const activeCurrencyInfo = getCurrencyInfo(currency);
  const defaultCurrencyInfo = getCurrencyInfo(defaultCurrency);
  const vendorCountry = resolveVendorCountry(vendor);

  const handleToggleNotifications = (nextValue: boolean) => {
    void dispatch(
      setNotificationsEnabledThunk({
        enabled: nextValue,
        authToken: token,
        userId: vendor?.id ?? null,
      })
    );
  };

  const pickerSelectedCode =
    pickerTarget?.kind === "hero"
      ? heroCurrencies[pickerTarget.slotIndex]
      : currency;

  const pickerTitle =
    pickerTarget?.kind === "hero"
      ? `Select Hero Card Slot ${pickerTarget.slotIndex + 1}`
      : "Select Global Currency";

  const pickerSubtitle =
    pickerTarget?.kind === "hero"
      ? "Shown on your Dashboard & Statement balance card"
      : `${ALL_CURRENCIES.length} world currencies available across the app`;

  const notificationDescription = !notificationsEnabled
    ? "Paused on this device. No push banners or alerts will appear."
    : permissionState === "denied"
      ? "Device notification permission is blocked in OS settings."
      : expoPushToken
        ? "Active on this device for top-ups, payments & payouts."
        : statusNote || "Enabled for payment, top-up, KYC & payout alerts.";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: getBottomSafePadding(insets, 36) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <VendorSubScreenHeader
          title="Settings"
          subtitle="Notifications, global currency & hero card currencies"
        />

        {/* Notifications Section */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>NOTIFICATIONS</Text>
          <View style={styles.card}>
            <View style={styles.switchRow}>
              <View
                style={[
                  styles.iconWell,
                  notificationsEnabled ? styles.iconWellActive : styles.iconWellMuted,
                ]}
              >
                <Ionicons
                  name={
                    notificationsEnabled
                      ? "notifications-outline"
                      : "notifications-off-outline"
                  }
                  size={19}
                  color={notificationsEnabled ? "#2621F3" : "#64748B"}
                />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowTitle}>Push & Alert Notifications</Text>
                <Text style={styles.rowSubtitle}>{notificationDescription}</Text>
              </View>
              {isTogglingNotifications ? (
                <ActivityIndicator size="small" color="#2621F3" />
              ) : (
                <Switch
                  value={notificationsEnabled}
                  onValueChange={handleToggleNotifications}
                  trackColor={{ false: "#CBD5E1", true: "#A5B4FC" }}
                  thumbColor={notificationsEnabled ? "#2621F3" : "#F8FAFC"}
                />
              )}
            </View>

            {notificationsEnabled && permissionState === "denied" ? (
              <Pressable
                style={styles.osSettingsBtn}
                onPress={() => void openAppNotificationSettingsAsync()}
              >
                <Ionicons name="settings-outline" size={15} color="#B45309" />
                <Text style={styles.osSettingsBtnText}>
                  Allow Notifications in System Settings
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Global App Currency */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>GLOBAL APP CURRENCY</Text>
          <View style={styles.card}>
            <Pressable
              style={({ pressed }) => [
                styles.currencySelectorRow,
                pressed ? styles.rowPressed : null,
              ]}
              onPress={() => setPickerTarget({ kind: "global" })}
            >
              <Text style={styles.flagLarge}>{activeCurrencyInfo.flag}</Text>
              <View style={styles.rowTextWrap}>
                <View style={styles.titleBadgeRow}>
                  <Text style={styles.rowTitle}>
                    {activeCurrencyInfo.code} · {activeCurrencyInfo.symbol}
                  </Text>
                  {currency === defaultCurrency ? (
                    <View style={styles.defaultPill}>
                      <Text style={styles.defaultPillText}>Country Default</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.rowSubtitle}>
                  {activeCurrencyInfo.name} — applies everywhere in the app
                </Text>
              </View>
              <View style={styles.changeChip}>
                <Text style={styles.changeChipText}>All ({ALL_CURRENCIES.length})</Text>
                <Ionicons name="chevron-forward" size={14} color="#2621F3" />
              </View>
            </Pressable>

            <View style={styles.divider} />

            <View style={styles.metaInfoRow}>
              <Ionicons name="globe-outline" size={15} color="#64748B" />
              <Text style={styles.metaInfoText}>
                Default from {vendorCountry?.flag ? `${vendorCountry.flag} ` : ""}
                {vendorCountry?.name || vendor?.countryCode || "account"}:{" "}
                <Text style={styles.metaInfoBold}>
                  {defaultCurrencyInfo.code} ({defaultCurrencyInfo.symbol})
                </Text>
                {"  ·  "}Sample: {formatAmountForCurrency(10000, currency)}
              </Text>
            </View>
          </View>
        </View>

        {/* 3 Hero Card Currencies */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>BALANCE HERO CARD (3 CURRENCIES)</Text>
            {hasCustomCurrency || hasCustomHeroCurrencies ? (
              <Pressable
                onPress={() =>
                  void dispatch(resetCurrencyPreferencesThunk({ vendor }))
                }
                hitSlop={8}
              >
                <Text style={styles.resetLink}>Reset Default</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.helperCopy}>
              Pick the 3 quick-switch currencies displayed on your Balance Hero
              Card. Tap any slot to pick from all currencies.
            </Text>

            {heroCurrencies.map((code, index) => {
              const info = getCurrencyInfo(code);
              const slotIndex = index as 0 | 1 | 2;
              const isCurrentlyActive = code === currency;

              return (
                <View key={`slot-${slotIndex}`}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <Pressable
                    style={({ pressed }) => [
                      styles.slotRow,
                      pressed ? styles.rowPressed : null,
                    ]}
                    onPress={() =>
                      setPickerTarget({ kind: "hero", slotIndex })
                    }
                  >
                    <View style={styles.slotIndexPill}>
                      <Text style={styles.slotIndexText}>#{slotIndex + 1}</Text>
                    </View>
                    <Text style={styles.flagMedium}>{info.flag}</Text>
                    <View style={styles.rowTextWrap}>
                      <View style={styles.titleBadgeRow}>
                        <Text style={styles.rowTitle}>
                          {info.code} ({info.symbol})
                        </Text>
                        {isCurrentlyActive ? (
                          <View style={styles.activePill}>
                            <Text style={styles.activePillText}>Active</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.rowSubtitle} numberOfLines={1}>
                        {info.name}
                      </Text>
                    </View>
                    <Text style={styles.slotActionText}>Change</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={15}
                      color="#94A3B8"
                    />
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>

      <CurrencyPickerModal
        visible={pickerTarget !== null}
        selectedCode={pickerSelectedCode}
        defaultCode={defaultCurrency}
        title={pickerTitle}
        subtitle={pickerSubtitle}
        onClose={() => setPickerTarget(null)}
        onSelect={(selected) => {
          if (pickerTarget?.kind === "global") {
            void dispatch(
              setGlobalCurrencyThunk({
                vendorId: vendor?.id ?? null,
                currency: selected.code,
              })
            );
          } else if (pickerTarget?.kind === "hero") {
            void dispatch(
              setHeroCurrencySlotThunk({
                vendorId: vendor?.id ?? null,
                index: pickerTarget.slotIndex,
                currency: selected.code,
              })
            );
          }
          setPickerTarget(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  sectionBlock: {
    marginBottom: 18,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.9,
    color: "#64748B",
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  resetLink: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2621F3",
    marginBottom: 8,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconWell: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  iconWellActive: {
    backgroundColor: "#EEF2FF",
  },
  iconWellMuted: {
    backgroundColor: "#F1F5F9",
  },
  rowTextWrap: {
    flex: 1,
    gap: 2,
  },
  titleBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  rowTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: "#0F172A",
  },
  rowSubtitle: {
    fontSize: 12,
    color: "#64748B",
    lineHeight: 16,
  },
  osSettingsBtn: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
    borderRadius: 10,
    paddingVertical: 9,
  },
  osSettingsBtnText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#B45309",
  },
  currencySelectorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
  },
  rowPressed: {
    opacity: 0.72,
  },
  flagLarge: {
    fontSize: 28,
  },
  flagMedium: {
    fontSize: 22,
  },
  changeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  changeChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2621F3",
  },
  defaultPill: {
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  defaultPillText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#047857",
  },
  activePill: {
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  activePillText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#2621F3",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#E2E8F0",
    marginVertical: 12,
  },
  metaInfoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  metaInfoText: {
    flex: 1,
    fontSize: 12,
    color: "#64748B",
    lineHeight: 17,
  },
  metaInfoBold: {
    fontWeight: "700",
    color: "#0F172A",
  },
  helperCopy: {
    fontSize: 12,
    color: "#64748B",
    lineHeight: 17,
    marginBottom: 12,
  },
  slotRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  slotIndexPill: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  slotIndexText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#334155",
  },
  slotActionText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2621F3",
  },
});

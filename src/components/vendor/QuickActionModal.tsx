import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppSelector } from "@/store/hooks";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import { getBottomSafePadding } from "@/utils/layout";

interface QuickActionModalProps {
  visible: boolean;
  onClose: () => void;
}

const HUB_ITEMS = [
  {
    title: "Company Top-Up & Proof",
    subtitle: "Request top-up and submit UTR / payment screenshots",
    route: "/Screens/vendor/topups" as const,
    icon: "arrow-up-circle-outline" as const,
    color: "#15803D",
    bg: "#DCFCE7",
  },
  {
    title: "Commission Withdrawals",
    subtitle: "Request commission payouts (Min ₹25,000) & confirm",
    route: "/Screens/vendor/withdrawals" as const,
    icon: "cash-outline" as const,
    color: "#7E22CE",
    bg: "#F3E8FF",
  },
  {
    title: "Bank Accounts",
    subtitle: "Manage settlement banks & set default account",
    route: "/Screens/vendor/bank-accounts" as const,
    icon: "business-outline" as const,
    color: "#1D4ED8",
    bg: "#DBEAFE",
  },
  {
    title: "Payment Wallets & UPI QR",
    subtitle: "Add UPI VPAs, QR images & default wallet",
    route: "/Screens/vendor/wallets" as const,
    icon: "qr-code-outline" as const,
    color: "#EA580C",
    bg: "#FFEDD5",
  },
  {
    title: "Verification Documents",
    subtitle: "Upload KYC files and view verification status",
    route: "/Screens/vendor/documents" as const,
    icon: "document-text-outline" as const,
    color: "#0F766E",
    bg: "#CCFBF1",
  },
  {
    title: "31 Tier Levels & Progress",
    subtitle: "Monthly top-up volume, movement log & commission rate",
    route: "/Screens/vendor/tiers" as const,
    icon: "trophy-outline" as const,
    color: "#2621F3",
    bg: "#EEF2FF",
  },
  {
    title: "Support & Live Chat Desk",
    subtitle: "Raise complaints, confirm payouts & chat with support",
    route: "/Screens/vendor/support" as const,
    icon: "headset-outline" as const,
    color: "#0284C7",
    bg: "#E0F2FE",
  },
];

export const QuickActionModal: React.FC<QuickActionModalProps> = ({
  visible,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { maxHeight: "88%" }]}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.hubBadge}>
                <MaterialCommunityIcons
                  name="view-grid-outline"
                  size={18}
                  color="#FFFFFF"
                />
              </View>
              <View>
                <Text style={styles.title}>Vendor Operations Hub</Text>
                <Text style={styles.subtitle}>
                  Select a workspace module to open
                </Text>
              </View>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color="#6B7280" />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.list,
              { paddingBottom: getBottomSafePadding(insets, 40) },
            ]}
          >
            {HUB_ITEMS.map((item) => {
              const subtitle =
                item.route === "/Screens/vendor/withdrawals"
                  ? `Request commission payouts (Min ${formatAmountForCurrency(25000, currency, { maximumFractionDigits: 0 })}) & confirm`
                  : item.subtitle;
              return (
              <Pressable
                key={item.route}
                style={styles.rowCard}
                onPress={() => {
                  onClose();
                  router.push(item.route);
                }}
              >
                <View style={[styles.iconBox, { backgroundColor: item.bg }]}>
                  <Ionicons name={item.icon} size={20} color={item.color} />
                </View>
                <View style={styles.rowTextWrap}>
                  <Text style={styles.rowTitle}>{item.title}</Text>
                  <Text style={styles.rowSubtitle}>{subtitle}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
              </Pressable>
            );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 18,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  hubBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#2621F3",
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  subtitle: {
    fontSize: 12,
    color: "#6B7280",
  },
  list: {
    gap: 9,
  },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 12,
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  rowTextWrap: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#111827",
  },
  rowSubtitle: {
    fontSize: 11.5,
    color: "#6B7280",
    marginTop: 1,
  },
});

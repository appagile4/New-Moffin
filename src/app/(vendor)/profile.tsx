import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AuthBrandHeader } from "@/components/auth/AuthBrandHeader";
import { findCountryByIso } from "@/constants/countryCodes";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  refreshVendorProfileThunk,
  signOutVendorThunk,
  updateVendorProfilePhotoThunk,
} from "@/store/slices/vendorAuthSlice";
import {
  fetchDashboardBundleThunk,
  updateVendorProfileThunk,
} from "@/store/slices/vendorPortalSlice";
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";

const MANAGEMENT_LINKS = [
  {
    title: "Top-Up Requests & Proofs",
    route: "/vendor/topups" as const,
    icon: "arrow-up-circle-outline" as const,
    color: "#15803D",
  },
  {
    title: "Commission Withdrawals (Min ₹25,000)",
    route: "/vendor/withdrawals" as const,
    icon: "cash-outline" as const,
    color: "#7E22CE",
  },
  {
    title: "Bank Accounts",
    route: "/vendor/bank-accounts" as const,
    icon: "business-outline" as const,
    color: "#1D4ED8",
  },
  {
    title: "Payment Wallets & UPI QR",
    route: "/vendor/wallets" as const,
    icon: "qr-code-outline" as const,
    color: "#EA580C",
  },
  {
    title: "KYC Verification Documents",
    route: "/vendor/documents" as const,
    icon: "document-text-outline" as const,
    color: "#0F766E",
  },
  {
    title: "31 Tier Levels & Monthly Progress",
    route: "/vendor/tiers" as const,
    icon: "trophy-outline" as const,
    color: "#2621F3",
  },
];

export default function VendorProfileScreen() {
  const dispatch = useAppDispatch();
  const {
    vendor,
    token,
    isRefreshing: refreshing,
    isUploadingPhoto,
    error: statusError,
  } = useAppSelector((state) => state.vendorAuth);
  const { fcfsStatus, tierProgress, isSaving } = useAppSelector(
    (state) => state.vendorPortal
  );

  const [editOpen, setEditOpen] = useState(false);
  const [firstNameInput, setFirstNameInput] = useState("");
  const [lastNameInput, setLastNameInput] = useState("");
  const [mobileInput, setMobileInput] = useState("");
  const [whatsappInput, setWhatsappInput] = useState("");
  const [telegramInput, setTelegramInput] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (token && !fcfsStatus) {
      void dispatch(fetchDashboardBundleThunk());
    }
  }, [dispatch, token, fcfsStatus]);

  const handleRefresh = () => {
    void dispatch(refreshVendorProfileThunk());
    if (token) void dispatch(fetchDashboardBundleThunk());
  };

  const handlePickAndUploadPhoto = async () => {
    if (isUploadingPhoto) return;
    const asset = await pickProfilePhotoAsset();
    if (asset) {
      await dispatch(updateVendorProfilePhotoThunk(asset));
    }
  };

  const openEditModal = () => {
    if (!vendor) return;
    setFirstNameInput(vendor.firstName || "");
    setLastNameInput(vendor.lastName || "");
    setMobileInput(vendor.localMobileNumber || vendor.mobileNumber || "");
    setWhatsappInput(
      vendor.localWhatsappNumber || vendor.whatsappNumber || ""
    );
    setTelegramInput(vendor.telegramId || "");
    setEditError(null);
    setEditOpen(true);
  };

  const handleSaveProfile = async () => {
    if (!firstNameInput.trim() || !lastNameInput.trim()) {
      setEditError("First and last name cannot be empty.");
      return;
    }

    try {
      await dispatch(
        updateVendorProfileThunk({
          payload: {
            firstName: firstNameInput.trim(),
            lastName: lastNameInput.trim(),
            mobileNumber: mobileInput.trim() || undefined,
            whatsappNumber: whatsappInput.trim(),
            telegramId: telegramInput.trim(),
          },
        })
      ).unwrap();
      setEditOpen(false);
    } catch (err) {
      setEditError(
        typeof err === "string" ? err : "Could not update profile."
      );
    }
  };

  const handleSignOut = async () => {
    await dispatch(signOutVendorThunk());
    router.replace("/(auth)/login_Register/vendorlogin");
  };

  if (!vendor) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>No active vendor session</Text>
          <Pressable
            style={styles.loginBackBtn}
            onPress={() => router.replace("/(auth)/login_Register/vendorlogin")}
          >
            <Text style={styles.loginBackText}>Go to Vendor Login</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const country = findCountryByIso(vendor.countryIso);
  const initials =
    `${vendor.firstName?.[0] || ""}${vendor.lastName?.[0] || ""}`.toUpperCase() ||
    "V";

  const statusColor =
    vendor.verificationStatus === "approved"
      ? { bg: "#DCFCE7", text: "#15803D" }
      : vendor.verificationStatus === "rejected"
        ? { bg: "#FEE2E2", text: "#B91C1C" }
        : { bg: "#FEF3C7", text: "#B45309" };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        <AuthBrandHeader
          tagline="Connected to Moffin Main Backend PostgreSQL account."
          topRight={
            <Pressable style={styles.logoutBtn} onPress={handleSignOut}>
              <Ionicons name="log-out-outline" size={16} color="#DC2626" />
              <Text style={styles.logoutText}>Sign Out</Text>
            </Pressable>
          }
        />

        {statusError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{statusError}</Text>
          </View>
        ) : null}

        <View style={styles.profileCard}>
          <Pressable
            onPress={handlePickAndUploadPhoto}
            disabled={isUploadingPhoto}
            style={styles.avatarTapTarget}
            accessibilityRole="button"
            accessibilityLabel="Upload or change profile photo"
          >
            {vendor.profilePhoto ? (
              <Image
                source={{ uri: vendor.profilePhoto }}
                style={styles.avatarImage}
                contentFit="cover"
              />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitials}>{initials}</Text>
              </View>
            )}
            <View style={styles.cameraBadge}>
              {isUploadingPhoto ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="camera" size={12} color="#FFFFFF" />
              )}
            </View>
          </Pressable>

          <View style={styles.profileMeta}>
            <Text style={styles.vendorName}>
              {vendor.firstName} {vendor.lastName}
            </Text>
            <Text style={styles.vendorEmail}>{vendor.email}</Text>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { backgroundColor: statusColor.bg }]}>
                <Text style={[styles.badgeText, { color: statusColor.text }]}>
                  KYC: {vendor.verificationStatus.toUpperCase()}
                </Text>
              </View>
              <Pressable
                style={[styles.badge, styles.tierBadge]}
                onPress={() => router.push("/vendor/tiers")}
              >
                <Text style={[styles.badgeText, styles.tierText]}>
                  {tierProgress?.currentTierName || vendor.currentTier} (
                  {tierProgress?.effectiveCommissionRate ??
                    vendor.effectiveCommissionRate}
                  %)
                </Text>
              </Pressable>
              <Pressable style={styles.photoUploadPill} onPress={openEditModal}>
                <Ionicons name="create-outline" size={12} color="#2621F3" />
                <Text style={styles.photoUploadPillText}>Edit Profile</Text>
              </Pressable>
            </View>
          </View>
        </View>

        {fcfsStatus ? (
          <View style={styles.fcfsCard}>
            <View style={styles.fcfsTop}>
              <Text style={styles.fcfsTitle}>FCFS Allocation Queue</Text>
              <View style={styles.fcfsPill}>
                <Text style={styles.fcfsPillText}>
                  Priority #{fcfsStatus.priorityPosition} of{" "}
                  {fcfsStatus.totalVendorsInQueue}
                </Text>
              </View>
            </View>
            <Text style={styles.fcfsMeta}>
              Ahead: {fcfsStatus.aheadInQueue} • Allocated Txns:{" "}
              {fcfsStatus.totalAllocatedTransactions} • Vol: ₹
              {fcfsStatus.totalAllocatedVolume.toLocaleString("en-IN")}
            </Text>
          </View>
        ) : null}

        <View style={styles.menuCard}>
          <Text style={styles.sectionTitle}>Vendor Workspace Modules</Text>
          {MANAGEMENT_LINKS.map((link, index) => (
            <Pressable
              key={link.route}
              style={[
                styles.menuRow,
                index === MANAGEMENT_LINKS.length - 1 ? styles.detailRowLast : null,
              ]}
              onPress={() => router.push(link.route)}
            >
              <View style={styles.menuLeft}>
                <Ionicons name={link.icon} size={18} color={link.color} />
                <Text style={styles.menuTitle}>{link.title}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#9CA3AF" />
            </Pressable>
          ))}
        </View>

        <View style={styles.detailsCard}>
          <Text style={styles.sectionTitle}>Account Details (PostgreSQL)</Text>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Mobile Number</Text>
            <Text style={styles.detailValue}>
              {country?.flag ? `${country.flag} ` : ""}
              {vendor.mobileNumber}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Country</Text>
            <Text style={styles.detailValue}>
              {vendor.countryName || vendor.countryIso || "Not specified"}
              {vendor.countryCode ? ` (${vendor.countryCode})` : ""}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>WhatsApp</Text>
            <Text style={styles.detailValue}>
              {vendor.whatsappNumber || "Not provided"}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Telegram ID</Text>
            <Text style={styles.detailValue}>
              {vendor.telegramId || "Not provided"}
            </Text>
          </View>

          <View style={[styles.detailRow, styles.detailRowLast]}>
            <Text style={styles.detailLabel}>Account Status</Text>
            <Text
              style={[
                styles.detailValue,
                { color: vendor.isActive ? "#15803D" : "#B91C1C" },
              ]}
            >
              {vendor.isActive ? "Active" : "Inactive"}
            </Text>
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={editOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Vendor Profile</Text>
              <Pressable onPress={() => setEditOpen(false)}>
                <Ionicons name="close" size={22} color="#6B7280" />
              </Pressable>
            </View>

            <TextInput
              style={styles.input}
              placeholder="First Name"
              placeholderTextColor="#9CA3AF"
              value={firstNameInput}
              onChangeText={setFirstNameInput}
            />
            <TextInput
              style={styles.input}
              placeholder="Last Name"
              placeholderTextColor="#9CA3AF"
              value={lastNameInput}
              onChangeText={setLastNameInput}
            />
            <TextInput
              style={styles.input}
              placeholder="Mobile Number"
              placeholderTextColor="#9CA3AF"
              keyboardType="phone-pad"
              value={mobileInput}
              onChangeText={setMobileInput}
            />
            <TextInput
              style={styles.input}
              placeholder="WhatsApp Number (optional)"
              placeholderTextColor="#9CA3AF"
              keyboardType="phone-pad"
              value={whatsappInput}
              onChangeText={setWhatsappInput}
            />
            <TextInput
              style={styles.input}
              placeholder="Telegram Handle (optional)"
              placeholderTextColor="#9CA3AF"
              autoCapitalize="none"
              value={telegramInput}
              onChangeText={setTelegramInput}
            />

            {editError ? <Text style={styles.errorText}>{editError}</Text> : null}

            <Pressable
              style={styles.saveBtn}
              onPress={handleSaveProfile}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>Save Changes</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#374151",
  },
  loginBackBtn: {
    backgroundColor: "#2621F3",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  loginBackText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 15,
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  logoutText: {
    color: "#DC2626",
    fontSize: 13,
    fontWeight: "600",
  },
  errorBanner: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: "#B91C1C",
    fontSize: 13,
    marginBottom: 8,
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F3F4F6",
    borderRadius: 14,
    padding: 16,
    gap: 14,
    marginBottom: 14,
  },
  avatarTapTarget: {
    position: "relative",
    width: 62,
    height: 62,
  },
  cameraBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#2621F3",
    borderWidth: 2,
    borderColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarImage: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#E5E7EB",
  },
  avatarFallback: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#2621F3",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitials: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "700",
  },
  profileMeta: { flex: 1 },
  vendorName: { fontSize: 18, fontWeight: "700", color: "#111827" },
  vendorEmail: { fontSize: 13.5, color: "#6B7280", marginTop: 2 },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 11.5, fontWeight: "700" },
  tierBadge: { backgroundColor: "#EEF2FF" },
  tierText: { color: "#3730A3" },
  photoUploadPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
  },
  photoUploadPillText: { fontSize: 11.5, fontWeight: "600", color: "#2621F3" },
  fcfsCard: {
    backgroundColor: "#EEF2FF",
    borderColor: "#C7D2FE",
    borderWidth: 1,
    borderRadius: 12,
    padding: 13,
    marginBottom: 14,
  },
  fcfsTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  fcfsTitle: { fontSize: 13.5, fontWeight: "700", color: "#1E1B4B" },
  fcfsPill: {
    backgroundColor: "#2621F3",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  fcfsPillText: { fontSize: 11, fontWeight: "700", color: "#FFFFFF" },
  fcfsMeta: { fontSize: 12, color: "#3730A3", fontWeight: "500" },
  menuCard: {
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
  },
  menuRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  menuLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  menuTitle: { fontSize: 13.5, fontWeight: "600", color: "#111827" },
  detailsCard: {
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 14,
    padding: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 10,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    gap: 12,
  },
  detailRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  detailLabel: { fontSize: 13, color: "#6B7280", fontWeight: "500" },
  detailValue: {
    fontSize: 13.5,
    color: "#111827",
    fontWeight: "600",
    textAlign: "right",
    flexShrink: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  modalCard: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 18 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  modalTitle: { fontSize: 16, fontWeight: "700", color: "#111827" },
  input: {
    backgroundColor: "#F3F4F6",
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: "#111827",
    marginBottom: 10,
  },
  saveBtn: {
    backgroundColor: "#2621F3",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
  },
  saveBtnText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "700" },
});

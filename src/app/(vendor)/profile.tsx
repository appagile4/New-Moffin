import { findCountryByIso } from "@/constants/countryCodes";
import { ProfileSkeletonView } from "@/components/vendor/VendorSkeletons";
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
import { getBottomSafePadding } from "@/utils/layout";
import { confirmPlatformAction } from "@/utils/platformAlert";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

const MANAGEMENT_LINKS = [
  {
    title: "Top-Up Requests",
    subtitle: "Create requests & upload payment proofs",
    route: "/Screens/vendor/topups" as const,
    icon: "arrow-up-circle-outline" as const,
    color: "#15803D",
    iconBg: "#DCFCE7",
  },
  {
    title: "Commission Withdrawals",
    subtitle: "Request payouts (Minimum ₹25,000)",
    route: "/Screens/vendor/withdrawals" as const,
    icon: "cash-outline" as const,
    color: "#7E22CE",
    iconBg: "#F3E8FF",
  },
  {
    title: "Bank Accounts",
    subtitle: "Manage saved settlement accounts",
    route: "/Screens/vendor/bank-accounts" as const,
    icon: "business-outline" as const,
    color: "#1D4ED8",
    iconBg: "#DBEAFE",
  },
  {
    title: "Payment Wallets & UPI",
    subtitle: "Manage wallet IDs & QR codes",
    route: "/Screens/vendor/wallets" as const,
    icon: "qr-code-outline" as const,
    color: "#EA580C",
    iconBg: "#FFEDD5",
  },
  {
    title: "Identity Documents",
    subtitle: "Upload & review verification files",
    route: "/Screens/vendor/documents" as const,
    icon: "document-text-outline" as const,
    color: "#0F766E",
    iconBg: "#CCFBF1",
  },
  {
    title: "Partner Tiers",
    subtitle: "Explore all 31 tiers & monthly progress",
    route: "/Screens/vendor/tiers" as const,
    icon: "trophy-outline" as const,
    color: "#2621F3",
    iconBg: "#E0E7FF",
  },
];

export default function VendorProfileScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const {
    vendor,
    token,
    isRefreshing: refreshing,
    isUploadingPhoto,
    error: statusError,
  } = useAppSelector((state) => state.vendorAuth);
  const { fcfsStatus, tierProgress, isSaving, isLoadingDashboard } = useAppSelector(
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

  const handleSignOut = () => {
    confirmPlatformAction({
      title: "Sign Out",
      message: "Sign out of your Mofinn vendor account on this device?",
      confirmLabel: "Sign Out",
      destructive: true,
      onConfirm: async () => {
        await dispatch(signOutVendorThunk());
        router.replace("/(auth)/login_Register/vendorlogin");
      },
    });
  };

  if (!vendor && isLoadingDashboard) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: getBottomSafePadding(insets) },
          ]}
        >
          <ProfileSkeletonView />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!vendor) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.emptyContainer}>
          <Ionicons name="person-circle-outline" size={56} color="#94A3B8" />
          <Text style={styles.emptyTitle}>You are not signed in</Text>
          <Pressable
            style={styles.loginBackBtn}
            onPress={() => router.replace("/(auth)/login_Register/vendorlogin")}
          >
            <Text style={styles.loginBackText}>Sign In</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const country = findCountryByIso(vendor.countryIso);
  const initials =
    `${vendor.firstName?.[0] || ""}${vendor.lastName?.[0] || ""}`.toUpperCase() ||
    "V";
  const memberCode = vendor.id
    ? `#${vendor.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`
    : "#—";

  const verificationMeta =
    vendor.verificationStatus === "approved"
      ? {
          label: "Verified",
          icon: "checkmark-circle" as const,
          bg: "#ECFDF5",
          border: "#A7F3D0",
          text: "#047857",
        }
      : vendor.verificationStatus === "rejected"
        ? {
            label: "Verification Rejected",
            icon: "close-circle" as const,
            bg: "#FEF2F2",
            border: "#FECACA",
            text: "#B91C1C",
          }
        : {
            label: "Pending Verification",
            icon: "time" as const,
            bg: "#FFFBEB",
            border: "#FDE68A",
            text: "#B45309",
          };

  const tierName = tierProgress?.currentTierName || vendor.currentTier || "Bronze V";
  const commissionRate =
    tierProgress?.effectiveCommissionRate ?? vendor.effectiveCommissionRate;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: getBottomSafePadding(insets) },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topBar}>
          <View>
            <Text style={styles.screenTitle}>Profile</Text>
            <Text style={styles.memberCode}>Partner ID {memberCode}</Text>
          </View>
          <Pressable
            style={styles.editTopButton}
            onPress={openEditModal}
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
          >
            <Ionicons name="create-outline" size={16} color="#2621F3" />
            <Text style={styles.editTopButtonText}>Edit</Text>
          </Pressable>
        </View>

        {statusError ? (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={16} color="#B91C1C" />
            <Text style={styles.errorBannerText}>{statusError}</Text>
          </View>
        ) : null}

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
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
              <Text style={styles.vendorName} numberOfLines={1}>
                {vendor.firstName} {vendor.lastName}
              </Text>
              <Text style={styles.vendorEmail} numberOfLines={1}>
                {vendor.email}
              </Text>

              <View style={styles.badgeRow}>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: verificationMeta.bg,
                      borderColor: verificationMeta.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={verificationMeta.icon}
                    size={12}
                    color={verificationMeta.text}
                  />
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: verificationMeta.text },
                    ]}
                  >
                    {verificationMeta.label}
                  </Text>
                </View>

                <Pressable
                  style={styles.tierPill}
                  onPress={() => router.push("/Screens/vendor/tiers")}
                >
                  <Ionicons name="trophy" size={11} color="#2621F3" />
                  <Text style={styles.tierPillText}>
                    {tierName} · {commissionRate}%
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>

        {fcfsStatus ? (
          <View style={styles.priorityCard}>
            <View style={styles.priorityHeader}>
              <View style={styles.priorityTitleRow}>
                <View style={styles.priorityIconBox}>
                  <Ionicons name="flash-outline" size={16} color="#2621F3" />
                </View>
                <Text style={styles.priorityTitle}>Order Priority</Text>
              </View>
              <View style={styles.priorityBadge}>
                <Text style={styles.priorityBadgeText}>
                  Rank #{fcfsStatus.priorityPosition} of{" "}
                  {fcfsStatus.totalVendorsInQueue}
                </Text>
              </View>
            </View>

            <View style={styles.priorityStatsRow}>
              <View style={styles.priorityStatCell}>
                <Text style={styles.priorityStatLabel}>Ahead</Text>
                <Text style={styles.priorityStatValue}>
                  {fcfsStatus.aheadInQueue}
                </Text>
              </View>
              <View style={styles.priorityStatDivider} />
              <View style={styles.priorityStatCell}>
                <Text style={styles.priorityStatLabel}>Allocated Orders</Text>
                <Text style={styles.priorityStatValue}>
                  {fcfsStatus.totalAllocatedTransactions}
                </Text>
              </View>
              <View style={styles.priorityStatDivider} />
              <View style={styles.priorityStatCell}>
                <Text style={styles.priorityStatLabel}>Volume</Text>
                <Text style={styles.priorityStatValue} numberOfLines={1}>
                  ₹{fcfsStatus.totalAllocatedVolume.toLocaleString("en-IN")}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Account & Banking</Text>
          {MANAGEMENT_LINKS.map((link, index) => (
            <Pressable
              key={link.route}
              style={({ pressed }) => [
                styles.menuRow,
                index === MANAGEMENT_LINKS.length - 1 ? styles.lastRow : null,
                pressed ? styles.rowPressed : null,
              ]}
              onPress={() => router.push(link.route)}
            >
              <View style={[styles.menuIconBox, { backgroundColor: link.iconBg }]}>
                <Ionicons name={link.icon} size={18} color={link.color} />
              </View>
              <View style={styles.menuTextGroup}>
                <Text style={styles.menuTitle}>{link.title}</Text>
                <Text style={styles.menuSubtitle}>{link.subtitle}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#9CA3AF" />
            </Pressable>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Personal Details</Text>

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <Ionicons name="call-outline" size={16} color="#64748B" />
              <Text style={styles.detailLabel}>Mobile Number</Text>
            </View>
            <Text style={styles.detailValue}>
              {country?.flag ? `${country.flag} ` : ""}
              {vendor.mobileNumber}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <Ionicons name="globe-outline" size={16} color="#64748B" />
              <Text style={styles.detailLabel}>Country</Text>
            </View>
            <Text style={styles.detailValue}>
              {vendor.countryName || vendor.countryIso || "Not specified"}
              {vendor.countryCode ? ` (${vendor.countryCode})` : ""}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <Ionicons name="logo-whatsapp" size={16} color="#64748B" />
              <Text style={styles.detailLabel}>WhatsApp</Text>
            </View>
            <Text style={styles.detailValue}>
              {vendor.whatsappNumber || "Not provided"}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <Ionicons name="paper-plane-outline" size={16} color="#64748B" />
              <Text style={styles.detailLabel}>Telegram</Text>
            </View>
            <Text style={styles.detailValue}>
              {vendor.telegramId || "Not provided"}
            </Text>
          </View>

          <View style={[styles.detailRow, styles.lastRow]}>
            <View style={styles.detailLeft}>
              <Ionicons
                name="shield-checkmark-outline"
                size={16}
                color="#64748B"
              />
              <Text style={styles.detailLabel}>Account Status</Text>
            </View>
            <View
              style={[
                styles.activePill,
                { backgroundColor: vendor.isActive ? "#ECFDF5" : "#FEF2F2" },
              ]}
            >
              <View
                style={[
                  styles.activeDot,
                  { backgroundColor: vendor.isActive ? "#10B981" : "#EF4444" },
                ]}
              />
              <Text
                style={[
                  styles.activePillText,
                  { color: vendor.isActive ? "#047857" : "#B91C1C" },
                ]}
              >
                {vendor.isActive ? "Active" : "Inactive"}
              </Text>
            </View>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.logoutBottomButton,
            pressed ? styles.logoutBottomButtonPressed : null,
          ]}
          onPress={handleSignOut}
          accessibilityRole="button"
          accessibilityLabel="Sign Out"
        >
          <Ionicons name="log-out-outline" size={18} color="#DC2626" />
          <Text style={styles.logoutBottomText}>Sign Out</Text>
        </Pressable>
      </ScrollView>

      <Modal
        visible={editOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={[styles.modalCard, { maxHeight: "88%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <Pressable
                style={styles.modalCloseBtn}
                onPress={() => setEditOpen(false)}
              >
                <Ionicons name="close" size={20} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                paddingBottom: getBottomSafePadding(insets, 40),
              }}
            >
              <Text style={styles.inputLabel}>First Name</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter first name"
                placeholderTextColor="#94A3B8"
                value={firstNameInput}
                onChangeText={setFirstNameInput}
              />

              <Text style={styles.inputLabel}>Last Name</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter last name"
                placeholderTextColor="#94A3B8"
                value={lastNameInput}
                onChangeText={setLastNameInput}
              />

              <Text style={styles.inputLabel}>Mobile Number</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter mobile number"
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
                value={mobileInput}
                onChangeText={setMobileInput}
              />

              <Text style={styles.inputLabel}>WhatsApp Number</Text>
              <TextInput
                style={styles.input}
                placeholder="Optional"
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
                value={whatsappInput}
                onChangeText={setWhatsappInput}
              />

              <Text style={styles.inputLabel}>Telegram Username</Text>
              <TextInput
                style={styles.input}
                placeholder="Optional"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                value={telegramInput}
                onChangeText={setTelegramInput}
              />

              {editError ? (
                <Text style={styles.modalErrorText}>{editError}</Text>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.cancelBtn}
                  onPress={() => setEditOpen(false)}
                  disabled={isSaving}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </Pressable>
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
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    paddingTop: 8,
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
    color: "#334155",
  },
  loginBackBtn: {
    backgroundColor: "#2621F3",
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
  },
  loginBackText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14.5,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    paddingTop: 4,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.3,
  },
  memberCode: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748B",
    marginTop: 2,
  },
  editTopButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#EEF2FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  editTopButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#2621F3",
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorBannerText: {
    flex: 1,
    color: "#B91C1C",
    fontSize: 12.5,
    fontWeight: "500",
  },
  heroCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    marginBottom: 14,
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatarTapTarget: {
    position: "relative",
    width: 68,
    height: 68,
  },
  avatarImage: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#E2E8F0",
  },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#2621F3",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitials: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "800",
  },
  cameraBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#0F172A",
    borderWidth: 2,
    borderColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  profileMeta: {
    flex: 1,
  },
  vendorName: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.2,
  },
  vendorEmail: {
    fontSize: 13,
    color: "#64748B",
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 10,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  tierPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#EEF2FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
  },
  tierPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#2621F3",
  },
  priorityCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 15,
    marginBottom: 14,
    shadowColor: "#0F172A",
    shadowOpacity: 0.025,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  priorityHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  priorityTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  priorityIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#EEF2FF",
    justifyContent: "center",
    alignItems: "center",
  },
  priorityTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
  },
  priorityBadge: {
    backgroundColor: "#2621F3",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  priorityBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  priorityStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: "#F1F5F9",
  },
  priorityStatCell: {
    flex: 1,
    alignItems: "center",
  },
  priorityStatDivider: {
    width: 1,
    height: 24,
    backgroundColor: "#E2E8F0",
  },
  priorityStatLabel: {
    fontSize: 11,
    color: "#64748B",
    fontWeight: "500",
    marginBottom: 2,
  },
  priorityStatValue: {
    fontSize: 13.5,
    fontWeight: "800",
    color: "#0F172A",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 16,
    paddingHorizontal: 15,
    paddingTop: 14,
    paddingBottom: 6,
    marginBottom: 14,
    shadowColor: "#0F172A",
    shadowOpacity: 0.02,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#0F172A",
    marginBottom: 8,
    letterSpacing: 0.1,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    gap: 12,
  },
  rowPressed: {
    opacity: 0.72,
  },
  menuIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  menuTextGroup: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#0F172A",
  },
  menuSubtitle: {
    fontSize: 11.5,
    color: "#64748B",
    marginTop: 1,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    gap: 12,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  detailLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  detailLabel: {
    fontSize: 13,
    color: "#64748B",
    fontWeight: "500",
  },
  detailValue: {
    fontSize: 13.5,
    color: "#0F172A",
    fontWeight: "600",
    textAlign: "right",
    flexShrink: 1,
  },
  activePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  activePillText: {
    fontSize: 12,
    fontWeight: "700",
  },
  logoutBottomButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 4,
  },
  logoutBottomButtonPressed: {
    opacity: 0.78,
  },
  logoutBottomText: {
    color: "#DC2626",
    fontSize: 14.5,
    fontWeight: "700",
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 18,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0F172A",
  },
  modalCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#F1F5F9",
    justifyContent: "center",
    alignItems: "center",
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
    marginBottom: 4,
  },
  input: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#0F172A",
    marginBottom: 10,
  },
  modalErrorText: {
    color: "#B91C1C",
    fontSize: 12.5,
    marginBottom: 10,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: "#F1F5F9",
    borderRadius: 11,
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelBtnText: {
    color: "#475569",
    fontSize: 14,
    fontWeight: "700",
  },
  saveBtn: {
    flex: 1,
    backgroundColor: "#2621F3",
    borderRadius: 11,
    paddingVertical: 12,
    alignItems: "center",
  },
  saveBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});

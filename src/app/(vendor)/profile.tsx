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
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Rect,
  Stop,
} from "react-native-svg";

const TREASURY_LINKS = [
  {
    title: "Top-Up Requests",
    subtitle: "Add wallet balance & upload proofs",
    route: "/Screens/vendor/topups" as const,
    icon: "arrow-up-circle-outline" as const,
  },
  {
    title: "Commission Withdrawals",
    subtitle: "Request payouts (Minimum ₹25,000)",
    route: "/Screens/vendor/withdrawals" as const,
    icon: "cash-outline" as const,
  },
  {
    title: "Bank Accounts",
    subtitle: "Manage saved settlement accounts",
    route: "/Screens/vendor/bank-accounts" as const,
    icon: "business-outline" as const,
  },
  {
    title: "Payment Wallets & UPI",
    subtitle: "Manage wallet IDs & QR codes",
    route: "/Screens/vendor/wallets" as const,
    icon: "qr-code-outline" as const,
  },
];

const COMPLIANCE_LINKS = [
  {
    key: "documents" as const,
    title: "Identity Documents",
    subtitle: "Upload & review verification files",
    route: "/Screens/vendor/documents" as const,
    icon: "document-text-outline" as const,
  },
  {
    key: "tiers" as const,
    title: "Partner Tiers",
    subtitle: "Explore all 31 tiers & monthly progress",
    route: "/Screens/vendor/tiers" as const,
    icon: "trophy-outline" as const,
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
  const { fcfsStatus, tierProgress, isSaving, isLoadingDashboard } =
    useAppSelector((state) => state.vendorPortal);

  const [editOpen, setEditOpen] = useState(false);
  const [firstNameInput, setFirstNameInput] = useState("");
  const [lastNameInput, setLastNameInput] = useState("");
  const [mobileInput, setMobileInput] = useState("");
  const [whatsappInput, setWhatsappInput] = useState("");
  const [telegramInput, setTelegramInput] = useState("");
  const [focusedField, setFocusedField] = useState<string | null>(null);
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
    setFocusedField(null);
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
          <View style={styles.emptyIconCircle}>
            <Ionicons name="person-outline" size={28} color="#475569" />
          </View>
          <Text style={styles.emptyTitle}>Session Not Active</Text>
          <Text style={styles.emptySubtitle}>
            Sign in to view your Moffin partner credentials and payouts.
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.loginBackBtn,
              pressed ? styles.pressedFade : null,
            ]}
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
          label: "Verified Partner",
          shortLabel: "Verified",
          dot: "#34D399",
          pillBg: "#ECFDF5",
          pillText: "#047857",
        }
      : vendor.verificationStatus === "rejected"
        ? {
            label: "Action Required",
            shortLabel: "Rejected",
            dot: "#F87171",
            pillBg: "#FEF2F2",
            pillText: "#B91C1C",
          }
        : {
            label: "Verification Pending",
            shortLabel: "Pending",
            dot: "#FBBF24",
            pillBg: "#FFFBEB",
            pillText: "#B45309",
          };

  const tierName =
    tierProgress?.currentTierName || vendor.currentTier || "Bronze V";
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
        {/* Minimal Editorial Top Header */}
        <View style={styles.topBar}>
          <Text style={styles.screenTitle}>Account</Text>
          <Pressable
            style={({ pressed }) => [
              styles.editTopButton,
              pressed ? styles.editTopButtonPressed : null,
            ]}
            onPress={openEditModal}
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
          >
            <Ionicons name="pencil-outline" size={14} color="#0F172A" />
            <Text style={styles.editTopButtonText}>Edit Details</Text>
          </Pressable>
        </View>

        {statusError ? (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={16} color="#B91C1C" />
            <Text style={styles.errorBannerText}>{statusError}</Text>
          </View>
        ) : null}

        {/* Partner Credential Surface */}
        <View style={styles.partnerCard}>
          <Svg
            style={StyleSheet.absoluteFill}
            viewBox="0 0 360 190"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient
                id="partnerSurfaceGrad"
                x1="0"
                y1="0"
                x2="1"
                y2="1"
              >
                <Stop offset="0" stopColor="#0F172A" stopOpacity="1" />
                <Stop offset="0.62" stopColor="#181B44" stopOpacity="1" />
                <Stop offset="1" stopColor="#1F246B" stopOpacity="1" />
              </LinearGradient>
            </Defs>
            <Rect
              x="0"
              y="0"
              width="360"
              height="190"
              rx="20"
              fill="url(#partnerSurfaceGrad)"
            />
            <Circle
              cx="326"
              cy="28"
              r="78"
              fill="none"
              stroke="rgba(255,255,255,0.05)"
              strokeWidth="1"
            />
            <Circle
              cx="326"
              cy="28"
              r="116"
              fill="none"
              stroke="rgba(255,255,255,0.035)"
              strokeWidth="1"
            />
          </Svg>

          <View style={styles.partnerCardBody}>
            <View style={styles.partnerHeaderRow}>
              <Pressable
                onPress={handlePickAndUploadPhoto}
                disabled={isUploadingPhoto}
                style={({ pressed }) => [
                  styles.avatarTapTarget,
                  pressed ? styles.pressedFade : null,
                ]}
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
                    <ActivityIndicator size="small" color="#0F172A" />
                  ) : (
                    <Ionicons name="camera" size={11} color="#0F172A" />
                  )}
                </View>
              </Pressable>

              <View style={styles.partnerIdentity}>
                <Text style={styles.vendorName} numberOfLines={1}>
                  {vendor.firstName} {vendor.lastName}
                </Text>
                <Text style={styles.vendorEmail} numberOfLines={1}>
                  {vendor.email}
                </Text>

                <View style={styles.verificationLine}>
                  <View
                    style={[
                      styles.verificationDot,
                      { backgroundColor: verificationMeta.dot },
                    ]}
                  />
                  <Text style={styles.verificationText}>
                    {verificationMeta.label}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.partnerDivider} />

            <View style={styles.telemetryStrip}>
              <Pressable
                style={styles.telemetryCell}
                onPress={() => router.push("/Screens/vendor/tiers")}
                hitSlop={6}
              >
                <Text style={styles.telemetryLabel}>PARTNER TIER</Text>
                <View style={styles.telemetryValueRow}>
                  <Text style={styles.telemetryValue} numberOfLines={1}>
                    {tierName}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={12}
                    color="rgba(226, 232, 240, 0.72)"
                  />
                </View>
              </Pressable>

              <View style={styles.telemetrySeparator} />

              <View style={styles.telemetryCell}>
                <Text style={styles.telemetryLabel}>COMMISSION</Text>
                <Text style={styles.telemetryValue} numberOfLines={1}>
                  {commissionRate ?? 0}%
                </Text>
              </View>

              <View style={styles.telemetrySeparator} />

              <View style={styles.telemetryCell}>
                <Text style={styles.telemetryLabel}>PARTNER ID</Text>
                <Text style={styles.telemetryValue} numberOfLines={1}>
                  {memberCode}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Order Queue Snapshot */}
        {fcfsStatus ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionLabel}>ORDER ALLOCATION</Text>
            <View style={styles.surfaceCard}>
              <View style={styles.priorityTopRow}>
                <View style={styles.priorityTitleGroup}>
                  <Ionicons name="pulse-outline" size={16} color="#0F172A" />
                  <Text style={styles.priorityHeading}>Queue Standing</Text>
                </View>
                <View style={styles.rankTag}>
                  <Text style={styles.rankTagText}>
                    Position #{fcfsStatus.priorityPosition} of{" "}
                    {fcfsStatus.totalVendorsInQueue}
                  </Text>
                </View>
              </View>

              <View style={styles.statsDivider} />

              <View style={styles.statsRow}>
                <View style={styles.statCol}>
                  <Text style={styles.statValue}>
                    {fcfsStatus.aheadInQueue}
                  </Text>
                  <Text style={styles.statCaption}>Ahead</Text>
                </View>

                <View style={styles.statVerticalLine} />

                <View style={styles.statCol}>
                  <Text style={styles.statValue}>
                    {fcfsStatus.totalAllocatedTransactions}
                  </Text>
                  <Text style={styles.statCaption}>Allocated</Text>
                </View>

                <View style={styles.statVerticalLine} />

                <View style={styles.statCol}>
                  <Text style={styles.statValue} numberOfLines={1}>
                    ₹{fcfsStatus.totalAllocatedVolume.toLocaleString("en-IN")}
                  </Text>
                  <Text style={styles.statCaption}>Volume</Text>
                </View>
              </View>
            </View>
          </View>
        ) : null}

        {/* Treasury & Payout Settings */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>TREASURY & PAYOUTS</Text>
          <View style={styles.groupedListCard}>
            {TREASURY_LINKS.map((link, index) => (
              <View key={link.route}>
                <Pressable
                  style={({ pressed }) => [
                    styles.listRow,
                    pressed ? styles.listRowPressed : null,
                  ]}
                  onPress={() => router.push(link.route)}
                >
                  <View style={styles.monochromeIconWell}>
                    <Ionicons name={link.icon} size={18} color="#1E293B" />
                  </View>
                  <View style={styles.rowTextWrap}>
                    <Text style={styles.rowTitle}>{link.title}</Text>
                    <Text style={styles.rowSubtitle}>{link.subtitle}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                </Pressable>
                {index < TREASURY_LINKS.length - 1 ? (
                  <View style={styles.insetSeparator} />
                ) : null}
              </View>
            ))}
          </View>
        </View>

        {/* Compliance & Partner Program */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>COMPLIANCE & TIERS</Text>
          <View style={styles.groupedListCard}>
            {COMPLIANCE_LINKS.map((link, index) => {
              const trailingBadge =
                link.key === "documents" ? (
                  <View
                    style={[
                      styles.inlineStatusPill,
                      { backgroundColor: verificationMeta.pillBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.inlineStatusText,
                        { color: verificationMeta.pillText },
                      ]}
                    >
                      {verificationMeta.shortLabel}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.inlineMetaValue}>{tierName}</Text>
                );

              return (
                <View key={link.route}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.listRow,
                      pressed ? styles.listRowPressed : null,
                    ]}
                    onPress={() => router.push(link.route)}
                  >
                    <View style={styles.monochromeIconWell}>
                      <Ionicons name={link.icon} size={18} color="#1E293B" />
                    </View>
                    <View style={styles.rowTextWrap}>
                      <Text style={styles.rowTitle}>{link.title}</Text>
                      <Text style={styles.rowSubtitle}>{link.subtitle}</Text>
                    </View>
                    {trailingBadge}
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color="#94A3B8"
                    />
                  </Pressable>
                  {index < COMPLIANCE_LINKS.length - 1 ? (
                    <View style={styles.insetSeparator} />
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>

        {/* Contact & Account Details */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>CONTACT & REGION</Text>
          <View style={styles.groupedListCard}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Mobile</Text>
              <Text style={styles.detailValue}>
                {country?.flag ? `${country.flag} ` : ""}
                {vendor.mobileNumber}
              </Text>
            </View>
            <View style={styles.plainSeparator} />

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Country</Text>
              <Text style={styles.detailValue}>
                {vendor.countryName || vendor.countryIso || "Not specified"}
                {vendor.countryCode ? ` (${vendor.countryCode})` : ""}
              </Text>
            </View>
            <View style={styles.plainSeparator} />

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>WhatsApp</Text>
              <Text
                style={[
                  styles.detailValue,
                  !vendor.whatsappNumber ? styles.detailMuted : null,
                ]}
              >
                {vendor.whatsappNumber || "Not linked"}
              </Text>
            </View>
            <View style={styles.plainSeparator} />

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Telegram</Text>
              <Text
                style={[
                  styles.detailValue,
                  !vendor.telegramId ? styles.detailMuted : null,
                ]}
              >
                {vendor.telegramId || "Not linked"}
              </Text>
            </View>
            <View style={styles.plainSeparator} />

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Account Status</Text>
              <View style={styles.accountStatusInline}>
                <View
                  style={[
                    styles.statusCircleDot,
                    {
                      backgroundColor: vendor.isActive ? "#10B981" : "#EF4444",
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.detailValue,
                    { color: vendor.isActive ? "#047857" : "#B91C1C" },
                  ]}
                >
                  {vendor.isActive ? "Active" : "Inactive"}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Quiet Executive Sign-Out Control */}
        <Pressable
          style={({ pressed }) => [
            styles.signOutCard,
            pressed ? styles.signOutCardPressed : null,
          ]}
          onPress={handleSignOut}
          accessibilityRole="button"
          accessibilityLabel="Sign Out"
        >
          <Ionicons name="log-out-outline" size={17} color="#DC2626" />
          <Text style={styles.signOutText}>Sign Out</Text>
        </Pressable>

        <Text style={styles.footerFootnote}>
          Moffin Partner Portal · {memberCode}
        </Text>
      </ScrollView>

      {/* Native Bottom-Sheet Style Edit Modal */}
      <Modal
        visible={editOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setEditOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable
            style={styles.backdropTapDismiss}
            onPress={() => setEditOpen(false)}
          />
          <View
            style={[
              styles.sheetCard,
              {
                maxHeight: "88%",
                paddingBottom: Math.max(insets.bottom, 22),
              },
            ]}
          >
            <View style={styles.sheetHandle} />

            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Edit Account Details</Text>
                <Text style={styles.modalSubtitle}>
                  Update your partner contact information
                </Text>
              </View>
              <Pressable
                style={styles.modalCloseBtn}
                onPress={() => setEditOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close edit sheet"
              >
                <Ionicons name="close" size={18} color="#475569" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.twoColRow}>
                <View style={styles.halfField}>
                  <Text style={styles.inputLabel}>First Name</Text>
                  <TextInput
                    style={[
                      styles.input,
                      focusedField === "firstName" ? styles.inputFocused : null,
                    ]}
                    placeholder="First name"
                    placeholderTextColor="#94A3B8"
                    value={firstNameInput}
                    onChangeText={setFirstNameInput}
                    onFocus={() => setFocusedField("firstName")}
                    onBlur={() => setFocusedField(null)}
                  />
                </View>

                <View style={styles.halfField}>
                  <Text style={styles.inputLabel}>Last Name</Text>
                  <TextInput
                    style={[
                      styles.input,
                      focusedField === "lastName" ? styles.inputFocused : null,
                    ]}
                    placeholder="Last name"
                    placeholderTextColor="#94A3B8"
                    value={lastNameInput}
                    onChangeText={setLastNameInput}
                    onFocus={() => setFocusedField("lastName")}
                    onBlur={() => setFocusedField(null)}
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>Mobile Number</Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === "mobile" ? styles.inputFocused : null,
                ]}
                placeholder="Enter mobile number"
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
                value={mobileInput}
                onChangeText={setMobileInput}
                onFocus={() => setFocusedField("mobile")}
                onBlur={() => setFocusedField(null)}
              />

              <Text style={styles.inputLabel}>WhatsApp Number</Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === "whatsapp" ? styles.inputFocused : null,
                ]}
                placeholder="Optional"
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
                value={whatsappInput}
                onChangeText={setWhatsappInput}
                onFocus={() => setFocusedField("whatsapp")}
                onBlur={() => setFocusedField(null)}
              />

              <Text style={styles.inputLabel}>Telegram Username</Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === "telegram" ? styles.inputFocused : null,
                ]}
                placeholder="Optional (e.g. @username)"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                value={telegramInput}
                onChangeText={setTelegramInput}
                onFocus={() => setFocusedField("telegram")}
                onBlur={() => setFocusedField(null)}
              />

              {editError ? (
                <View style={styles.modalErrorBox}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={15}
                    color="#B91C1C"
                  />
                  <Text style={styles.modalErrorText}>{editError}</Text>
                </View>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  style={({ pressed }) => [
                    styles.cancelBtn,
                    pressed ? styles.pressedFade : null,
                  ]}
                  onPress={() => setEditOpen(false)}
                  disabled={isSaving}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.saveBtn,
                    pressed ? styles.pressedFade : null,
                  ]}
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
    backgroundColor: "#F6F7FB",
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  pressedFade: {
    opacity: 0.78,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#EEF2F7",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#0F172A",
  },
  emptySubtitle: {
    fontSize: 13.5,
    color: "#64748B",
    textAlign: "center",
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 19,
  },
  loginBackBtn: {
    backgroundColor: "#0F172A",
    paddingHorizontal: 26,
    paddingVertical: 13,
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
    marginBottom: 16,
    paddingTop: 4,
  },
  screenTitle: {
    fontSize: 25,
    fontWeight: "800",
    color: "#0B1220",
    letterSpacing: -0.5,
  },
  editTopButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
  },
  editTopButtonPressed: {
    backgroundColor: "#F1F5F9",
  },
  editTopButtonText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#0F172A",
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
  partnerCard: {
    borderRadius: 20,
    overflow: "hidden",
    marginBottom: 22,
    backgroundColor: "#0F172A",
    shadowColor: "#0F172A",
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  partnerCardBody: {
    padding: 18,
  },
  partnerHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatarTapTarget: {
    position: "relative",
    width: 62,
    height: 62,
  },
  avatarImage: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.28)",
    backgroundColor: "#1E293B",
  },
  avatarFallback: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#2621F3",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.28)",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitials: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  cameraBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#0F172A",
    justifyContent: "center",
    alignItems: "center",
  },
  partnerIdentity: {
    flex: 1,
  },
  vendorName: {
    fontSize: 18.5,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  vendorEmail: {
    fontSize: 12.5,
    color: "rgba(226, 232, 240, 0.76)",
    marginTop: 2,
  },
  verificationLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
  },
  verificationDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  verificationText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#E2E8F0",
  },
  partnerDivider: {
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    marginVertical: 15,
  },
  telemetryStrip: {
    flexDirection: "row",
    alignItems: "center",
  },
  telemetryCell: {
    flex: 1,
  },
  telemetrySeparator: {
    width: 1,
    height: 28,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    marginHorizontal: 10,
  },
  telemetryLabel: {
    fontSize: 9.5,
    fontWeight: "600",
    color: "rgba(203, 213, 225, 0.72)",
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  telemetryValueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  telemetryValue: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
    fontVariant: ["tabular-nums"],
  },
  sectionBlock: {
    marginBottom: 20,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748B",
    letterSpacing: 0.9,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  surfaceCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E8ECF4",
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  priorityTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  priorityTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  priorityHeading: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
  },
  rankTag: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rankTagText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#1E293B",
    fontVariant: ["tabular-nums"],
  },
  statsDivider: {
    height: 1,
    backgroundColor: "#F1F5F9",
    marginVertical: 12,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  statCol: {
    flex: 1,
    alignItems: "center",
  },
  statVerticalLine: {
    width: 1,
    height: 26,
    backgroundColor: "#EEF2F7",
  },
  statValue: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0F172A",
    fontVariant: ["tabular-nums"],
  },
  statCaption: {
    fontSize: 11,
    color: "#64748B",
    fontWeight: "500",
    marginTop: 2,
  },
  groupedListCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E8ECF4",
    overflow: "hidden",
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    paddingHorizontal: 15,
    gap: 12,
    backgroundColor: "#FFFFFF",
  },
  listRowPressed: {
    backgroundColor: "#F8FAFC",
  },
  monochromeIconWell: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#F4F6FA",
    borderWidth: 1,
    borderColor: "#EBF0F7",
    justifyContent: "center",
    alignItems: "center",
  },
  rowTextWrap: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#0F172A",
  },
  rowSubtitle: {
    fontSize: 12,
    color: "#64748B",
    marginTop: 1.5,
  },
  insetSeparator: {
    height: 1,
    backgroundColor: "#F1F5F9",
    marginLeft: 63,
  },
  plainSeparator: {
    height: 1,
    backgroundColor: "#F1F5F9",
    marginLeft: 16,
  },
  inlineStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  inlineStatusText: {
    fontSize: 11,
    fontWeight: "700",
  },
  inlineMetaValue: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#475569",
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 13.5,
    paddingHorizontal: 16,
    gap: 14,
  },
  detailLabel: {
    fontSize: 13.5,
    color: "#64748B",
    fontWeight: "500",
  },
  detailValue: {
    fontSize: 13.5,
    color: "#0F172A",
    fontWeight: "600",
    textAlign: "right",
    flexShrink: 1,
    fontVariant: ["tabular-nums"],
  },
  detailMuted: {
    color: "#94A3B8",
    fontWeight: "500",
  },
  accountStatusInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusCircleDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  signOutCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E8ECF4",
    borderRadius: 16,
    paddingVertical: 14,
    marginTop: 2,
  },
  signOutCardPressed: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
  },
  signOutText: {
    color: "#DC2626",
    fontSize: 14,
    fontWeight: "600",
  },
  footerFootnote: {
    textAlign: "center",
    fontSize: 11.5,
    color: "#94A3B8",
    fontWeight: "500",
    marginTop: 14,
    fontVariant: ["tabular-nums"],
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  backdropTapDismiss: {
    flex: 1,
  },
  sheetCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#CBD5E1",
    marginBottom: 14,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#0F172A",
    letterSpacing: -0.3,
  },
  modalSubtitle: {
    fontSize: 12.5,
    color: "#64748B",
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F1F5F9",
    justifyContent: "center",
    alignItems: "center",
  },
  twoColRow: {
    flexDirection: "row",
    gap: 10,
  },
  halfField: {
    flex: 1,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
    marginBottom: 5,
  },
  input: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: "#0F172A",
    marginBottom: 12,
  },
  inputFocused: {
    borderColor: "#2621F3",
    backgroundColor: "#FFFFFF",
  },
  modalErrorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: 12,
  },
  modalErrorText: {
    flex: 1,
    color: "#B91C1C",
    fontSize: 12.5,
    fontWeight: "500",
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: "#F1F5F9",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  cancelBtnText: {
    color: "#334155",
    fontSize: 14,
    fontWeight: "600",
  },
  saveBtn: {
    flex: 1,
    backgroundColor: "#0F172A",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  saveBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});

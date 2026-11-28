import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import React from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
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
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";

export default function VendorProfileScreen() {
  const dispatch = useAppDispatch();
  const {
    vendor,
    isRefreshing: refreshing,
    isUploadingPhoto,
    error: statusError,
  } = useAppSelector((state) => state.vendorAuth);

  const handleRefresh = () => {
    void dispatch(refreshVendorProfileThunk());
  };

  const handlePickAndUploadPhoto = async () => {
    if (isUploadingPhoto) return;
    const asset = await pickProfilePhotoAsset();
    if (asset) {
      await dispatch(updateVendorProfilePhotoThunk(asset));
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
              <View style={[styles.badge, styles.tierBadge]}>
                <Text style={[styles.badgeText, styles.tierText]}>
                  {vendor.currentTier} ({vendor.effectiveCommissionRate}%)
                </Text>
              </View>
              <Pressable
                style={styles.photoUploadPill}
                onPress={handlePickAndUploadPhoto}
                disabled={isUploadingPhoto}
              >
                <Ionicons
                  name="cloud-upload-outline"
                  size={12}
                  color="#2621F3"
                />
                <Text style={styles.photoUploadPillText}>
                  {isUploadingPhoto
                    ? "Uploading..."
                    : vendor.profilePhoto
                      ? "Change Photo"
                      : "Upload Photo"}
                </Text>
              </Pressable>
            </View>
          </View>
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

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Email Verification</Text>
            <Text
              style={[
                styles.detailValue,
                { color: vendor.isEmailVerified ? "#15803D" : "#B45309" },
              ]}
            >
              {vendor.isEmailVerified ? "Verified" : "Pending OTP"}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Profile Photo URL</Text>
            <Text style={styles.detailValue} numberOfLines={1}>
              {vendor.profilePhoto ? "Saved on Cloudinary" : "Not uploaded"}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  scrollContent: {
    paddingHorizontal: 22,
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
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F3F4F6",
    borderRadius: 14,
    padding: 16,
    gap: 14,
    marginBottom: 18,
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
  profileMeta: {
    flex: 1,
  },
  vendorName: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
  },
  vendorEmail: {
    fontSize: 13.5,
    color: "#6B7280",
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  tierBadge: {
    backgroundColor: "#EEF2FF",
  },
  tierText: {
    color: "#3730A3",
  },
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
  photoUploadPillText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#2621F3",
  },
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
    marginBottom: 12,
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
  detailLabel: {
    fontSize: 13,
    color: "#6B7280",
    fontWeight: "500",
  },
  detailValue: {
    fontSize: 13.5,
    color: "#111827",
    fontWeight: "600",
    textAlign: "right",
    flexShrink: 1,
  },
});

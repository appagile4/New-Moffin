import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import React, { memo, useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { NotificationCenterModal } from "@/components/notifications/NotificationCenterModal";
import { useAppSelector } from "@/store/hooks";

interface VendorHeaderBarProps {
  pendingCount?: number;
}

export const VendorHeaderBar: React.FC<VendorHeaderBarProps> = memo(
  ({ pendingCount = 0 }) => {
    const vendor = useAppSelector((state) => state.vendorAuth.vendor);
    const tierProgressName = useAppSelector(
      (state) => state.vendorPortal.tierProgress?.currentTierName
    );
    const unreadCount = useAppSelector(
      (state) => state.notifications.unreadCount
    );
    const [notificationsOpen, setNotificationsOpen] = useState(false);

    const { displayName, shortCode, initials } = useMemo(() => {
      const name = vendor
        ? `${vendor.firstName}${vendor.lastName ? ` ${vendor.lastName}` : ""}`.trim()
        : "Vendor";
      const code = vendor?.id
        ? `#${vendor.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`
        : "#—";
      const init = vendor
        ? `${vendor.firstName?.[0] || ""}${vendor.lastName?.[0] || ""}`.toUpperCase() ||
          "V"
        : "V";
      return { displayName: name, shortCode: code, initials: init };
    }, [vendor]);

    const tierLabel = tierProgressName || vendor?.currentTier || "Bronze V";

    const handleOpenNotifications = useCallback(() => {
      setNotificationsOpen(true);
    }, []);

    const handleCloseNotifications = useCallback(() => {
      setNotificationsOpen(false);
    }, []);

    const handleNavigateProfile = useCallback(() => {
      router.navigate("/(vendor)/profile");
    }, []);

    const handleNavigateTiers = useCallback(() => {
      router.push("/Screens/vendor/tiers");
    }, []);

    const hasUnreadAlerts = unreadCount > 0 || pendingCount > 0;

    return (
      <View style={styles.headerRow}>
        <Pressable style={styles.userLeft} onPress={handleNavigateProfile}>
          {vendor?.profilePhoto ? (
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

          <View style={styles.userMeta}>
            <Text style={styles.userName} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={styles.userCode}>{shortCode}</Text>
          </View>
        </Pressable>

        <View style={styles.rightActions}>
          <Pressable style={styles.tierPill} onPress={handleNavigateTiers}>
            <View style={styles.tierCoin}>
              <MaterialCommunityIcons
                name="star-four-points"
                size={11}
                color="#FFFFFF"
              />
            </View>
            <Text style={styles.tierLabel} numberOfLines={1}>
              {tierLabel}
            </Text>
          </Pressable>

          <Pressable
            style={styles.bellButton}
            onPress={handleOpenNotifications}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
          >
            <Ionicons name="notifications-outline" size={20} color="#111827" />
            {unreadCount > 0 ? (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>
                  {unreadCount > 99 ? "99+" : unreadCount}
                </Text>
              </View>
            ) : hasUnreadAlerts ? (
              <View style={styles.bellDot} />
            ) : null}
          </Pressable>
        </View>

        {notificationsOpen ? (
          <NotificationCenterModal
            visible
            onClose={handleCloseNotifications}
            pendingTransactionsCount={pendingCount}
          />
        ) : null}
      </View>
    );
  }
);
VendorHeaderBar.displayName = "VendorHeaderBar";

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 6,
    marginBottom: 14,
    gap: 10,
  },
  userLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 11,
  },
  avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FDE047",
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FACC15",
    borderWidth: 2,
    borderColor: "#FEF08A",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitials: {
    fontSize: 16,
    fontWeight: "800",
    color: "#1E1B4B",
  },
  userMeta: {
    flex: 1,
  },
  userName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  userCode: {
    fontSize: 12.5,
    fontWeight: "500",
    color: "#9CA3AF",
    marginTop: 1,
  },
  rightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  tierPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#F1F5F9",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 6,
  },
  tierCoin: {
    width: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: "#B46936",
    justifyContent: "center",
    alignItems: "center",
  },
  tierLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1F2937",
    maxWidth: 88,
  },
  bellButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#F1F5F9",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  bellDot: {
    position: "absolute",
    top: 9,
    right: 10,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#EF4444",
  },
  unreadBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: "#EF4444",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  unreadBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },
});

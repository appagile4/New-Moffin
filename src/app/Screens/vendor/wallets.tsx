import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import { CardListSkeleton } from "@/components/vendor/VendorSkeletons";
import { VendorSubScreenHeader } from "@/components/vendor/VendorSubScreenHeader";
import type { ProfilePhotoAsset } from "@/services/vendorAuthApi";
import type { VendorPaymentWallet } from "@/services/vendorPortalApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  addWalletThunk,
  deleteWalletThunk,
  fetchWalletsThunk,
  setDefaultWalletThunk,
  updateWalletThunk,
} from "@/store/slices/vendorPortalSlice";
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";
import { getBottomSafePadding } from "@/utils/layout";
import { confirmPlatformAction } from "@/utils/platformAlert";

export default function VendorWalletsScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const { wallets, isSaving, isLoadingWallets } = useAppSelector(
    (state) => state.vendorPortal
  );

  const [refreshing, setRefreshing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VendorPaymentWallet | null>(null);

  const [walletName, setWalletName] = useState("");
  const [walletIdInput, setWalletIdInput] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [qrAsset, setQrAsset] = useState<ProfilePhotoAsset | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (token) {
      void dispatch(fetchWalletsThunk());
    }
  }, [dispatch, token]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await dispatch(fetchWalletsThunk());
    setRefreshing(false);
  }, [dispatch]);

  const openAddModal = useCallback(() => {
    setEditing(null);
    setWalletName("");
    setWalletIdInput("");
    setIsDefault(wallets.length === 0);
    setQrAsset(null);
    setFormError(null);
    setModalOpen(true);
  }, [wallets.length]);

  const openEditModal = useCallback((w: VendorPaymentWallet) => {
    setEditing(w);
    setWalletName(w.walletName);
    setWalletIdInput(w.walletId);
    setIsDefault(w.isDefault);
    setQrAsset(null);
    setFormError(null);
    setModalOpen(true);
  }, []);

  const handlePickQr = async () => {
    const picked = await pickProfilePhotoAsset();
    if (picked) {
      setQrAsset(picked);
    }
  };

  const handleSave = async () => {
    if (!walletName.trim() || !walletIdInput.trim()) {
      setFormError("Wallet / UPI app name and Wallet ID (VPA) are required.");
      return;
    }

    try {
      if (editing) {
        await dispatch(
          updateWalletThunk({
            walletSubId: editing.id,
            payload: {
              walletName: walletName.trim(),
              walletId: walletIdInput.trim(),
              isDefault,
            },
            qrAsset,
          })
        ).unwrap();
      } else {
        await dispatch(
          addWalletThunk({
            payload: {
              walletName: walletName.trim(),
              walletId: walletIdInput.trim(),
              isDefault,
            },
            qrAsset,
          })
        ).unwrap();
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(typeof err === "string" ? err : "Could not save wallet.");
    }
  };

  const handleDelete = useCallback(
    (w: VendorPaymentWallet) => {
      confirmPlatformAction({
        title: "Delete Wallet",
        message: `Remove ${w.walletName} (${w.walletId})?`,
        confirmLabel: "Delete",
        destructive: true,
        onConfirm: () => {
          void dispatch(deleteWalletThunk(w.id));
        },
      });
    },
    [dispatch]
  );

  const keyExtractor = useCallback((item: VendorPaymentWallet) => item.id, []);

  const contentContainerStyle = useMemo(
    () => [styles.scrollContent, { paddingBottom: getBottomSafePadding(insets) }],
    [insets]
  );

  const renderWalletItem = useCallback(
    ({ item: w }: { item: VendorPaymentWallet }) => (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          {w.qrCode ? (
            <Image
              source={{ uri: w.qrCode }}
              style={styles.qrThumb}
              contentFit="cover"
            />
          ) : (
            <View style={styles.qrPlaceholder}>
              <Ionicons name="qr-code-outline" size={22} color="#2621F3" />
            </View>
          )}

          <View style={styles.walletMeta}>
            <Text style={styles.walletName}>{w.walletName}</Text>
            <Text style={styles.walletId}>{w.walletId}</Text>
          </View>

          {w.isDefault ? (
            <View style={styles.defaultPill}>
              <Text style={styles.defaultText}>DEFAULT</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.actionsRow}>
          {!w.isDefault ? (
            <Pressable
              style={styles.actionChip}
              onPress={() => void dispatch(setDefaultWalletThunk(w.id))}
            >
              <Text style={styles.actionChipText}>Set Default</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.actionChip} onPress={() => openEditModal(w)}>
            <Text style={styles.actionChipText}>Edit</Text>
          </Pressable>
          <Pressable
            style={[styles.actionChip, styles.deleteChip]}
            onPress={() => handleDelete(w)}
          >
            <Text style={styles.deleteChipText}>Delete</Text>
          </Pressable>
        </View>
      </View>
    ),
    [dispatch, handleDelete, openEditModal]
  );

  const listHeader = useMemo(
    () => (
      <VendorSubScreenHeader
        title="Wallets & UPI QR"
        subtitle="Manage UPI VPAs and QR code images"
        rightSlot={
          <Pressable style={styles.addBtn} onPress={openAddModal}>
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        }
      />
    ),
    [openAddModal]
  );

  const listEmpty = useMemo(
    () =>
      isLoadingWallets ? (
        <CardListSkeleton count={3} />
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            No UPI / payment wallets added yet. Tap Add to create one.
          </Text>
        </View>
      ),
    [isLoadingWallets]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <FlatList
        data={wallets}
        keyExtractor={keyExtractor}
        renderItem={renderWalletItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      />

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={[styles.modalCard, { maxHeight: "88%" }]}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                paddingBottom: getBottomSafePadding(insets, 36),
              }}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {editing ? "Edit Payment Wallet" : "Add Payment Wallet"}
                </Text>
                <Pressable onPress={() => setModalOpen(false)}>
                  <Ionicons name="close" size={22} color="#6B7280" />
                </Pressable>
              </View>

              <TextInput
                style={styles.input}
                placeholder="Wallet Name (e.g. PhonePe / GPay / Paytm)"
                placeholderTextColor="#9CA3AF"
                value={walletName}
                onChangeText={setWalletName}
              />
              <TextInput
                style={styles.input}
                placeholder="UPI ID / Wallet Address (e.g. name@ybl)"
                placeholderTextColor="#9CA3AF"
                autoCapitalize="none"
                value={walletIdInput}
                onChangeText={setWalletIdInput}
              />

              <Pressable style={styles.qrPickBtn} onPress={handlePickQr}>
                <Ionicons name="image-outline" size={18} color="#2621F3" />
                <Text style={styles.qrPickText}>
                  {qrAsset
                    ? `QR Selected: ${qrAsset.fileName || "Ready to upload"}`
                    : "Upload QR Code Image (Optional)"}
                </Text>
              </Pressable>

              <Pressable
                style={styles.checkRow}
                onPress={() => setIsDefault(!isDefault)}
              >
                <Ionicons
                  name={isDefault ? "checkbox" : "square-outline"}
                  size={20}
                  color="#2621F3"
                />
                <Text style={styles.checkLabel}>Set as default wallet</Text>
              </Pressable>

              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

              <Pressable
                style={styles.saveBtn}
                onPress={handleSave}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>
                    {editing ? "Update Wallet" : "Save Wallet"}
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F9FAFB" },
  scrollContent: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 32 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#2621F3",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  addBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  emptyBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 24,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    alignItems: "center",
  },
  emptyText: { fontSize: 13, color: "#6B7280", textAlign: "center" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 14,
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 10,
  },
  qrThumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: "#F3F4F6",
  },
  qrPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: "#EEF2FF",
    justifyContent: "center",
    alignItems: "center",
  },
  walletMeta: { flex: 1 },
  walletName: { fontSize: 15, fontWeight: "700", color: "#111827" },
  walletId: { fontSize: 12.5, color: "#4B5563", marginTop: 2 },
  defaultPill: {
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  defaultText: { fontSize: 10.5, fontWeight: "800", color: "#15803D" },
  actionsRow: { flexDirection: "row", gap: 8 },
  actionChip: {
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  actionChipText: { fontSize: 12, fontWeight: "700", color: "#2621F3" },
  deleteChip: { backgroundColor: "#FEF2F2" },
  deleteChipText: { fontSize: 12, fontWeight: "700", color: "#DC2626" },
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
  qrPickBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#C7D2FE",
    backgroundColor: "#EEF2FF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 12,
  },
  qrPickText: { fontSize: 12.5, fontWeight: "600", color: "#2621F3", flex: 1 },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  checkLabel: { fontSize: 13, color: "#374151", fontWeight: "600" },
  errorText: { fontSize: 12.5, color: "#DC2626", marginBottom: 10 },
  saveBtn: {
    backgroundColor: "#2621F3",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
  },
  saveBtnText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "700" },
});

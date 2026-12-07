import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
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
import type { VendorDocumentItem } from "@/services/vendorPortalApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  deleteDocumentThunk,
  fetchDocumentsThunk,
  uploadDocumentThunk,
} from "@/store/slices/vendorPortalSlice";
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";
import { getBottomSafePadding } from "@/utils/layout";
import { confirmPlatformAction } from "@/utils/platformAlert";
import { formatDateTimeLabel } from "@/utils/walletMetrics";

const DOC_TYPES = [
  { key: "pan_card", label: "PAN Card" },
  { key: "national_id", label: "Aadhaar / ID" },
  { key: "business_license", label: "Business License" },
  { key: "bank_statement", label: "Bank Statement" },
];

export default function VendorDocumentsScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const { documents, isSaving, isLoadingDocuments } = useAppSelector(
    (state) => state.vendorPortal
  );

  const [refreshing, setRefreshing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [docType, setDocType] = useState("pan_card");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [asset, setAsset] = useState<ProfilePhotoAsset | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (token) {
      void dispatch(fetchDocumentsThunk());
    }
  }, [dispatch, token]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await dispatch(fetchDocumentsThunk());
    setRefreshing(false);
  }, [dispatch]);

  const handlePickFile = async () => {
    const picked = await pickProfilePhotoAsset();
    if (picked) {
      setAsset(picked);
      setFormError(null);
    }
  };

  const handleUpload = async () => {
    if (!title.trim()) {
      setFormError("Document title is required.");
      return;
    }
    if (!asset) {
      setFormError("Please select a document image to upload.");
      return;
    }

    try {
      await dispatch(
        uploadDocumentThunk({
          payload: {
            documentType: docType,
            title: title.trim(),
            notes: notes.trim() || undefined,
          },
          asset,
        })
      ).unwrap();
      setModalOpen(false);
      setTitle("");
      setNotes("");
      setAsset(null);
    } catch (err) {
      setFormError(
        typeof err === "string" ? err : "Failed to upload verification document."
      );
    }
  };

  const handleDelete = useCallback(
    (doc: VendorDocumentItem) => {
      confirmPlatformAction({
        title: "Delete Document",
        message: `Remove "${doc.title}"?`,
        confirmLabel: "Delete",
        destructive: true,
        onConfirm: () => {
          void dispatch(deleteDocumentThunk(doc.id));
        },
      });
    },
    [dispatch]
  );

  const keyExtractor = useCallback((item: VendorDocumentItem) => item.id, []);

  const contentContainerStyle = useMemo(
    () => [styles.scrollContent, { paddingBottom: getBottomSafePadding(insets) }],
    [insets]
  );

  const renderDocumentItem = useCallback(
    ({ item: doc }: { item: VendorDocumentItem }) => {
      const statusPalette =
        doc.status === "approved"
          ? { bg: "#DCFCE7", text: "#15803D" }
          : doc.status === "rejected"
            ? { bg: "#FEE2E2", text: "#DC2626" }
            : { bg: "#FEF3C7", text: "#B45309" };

      return (
        <View style={styles.card}>
          <View style={styles.cardRow}>
            <Image
              source={{ uri: doc.fileUrl }}
              style={styles.thumb}
              contentFit="cover"
            />
            <View style={styles.docMeta}>
              <Text style={styles.docTitle}>{doc.title}</Text>
              <Text style={styles.docType}>
                {doc.documentType.replace(/_/g, " ").toUpperCase()} •{" "}
                {formatDateTimeLabel(doc.createdAt)}
              </Text>
              {doc.notes ? (
                <Text style={styles.docNotes}>{doc.notes}</Text>
              ) : null}
            </View>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: statusPalette.bg },
              ]}
            >
              <Text style={[styles.statusText, { color: statusPalette.text }]}>
                {doc.status.toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              style={styles.actionChip}
              onPress={() => void Linking.openURL(doc.fileUrl)}
            >
              <Text style={styles.actionChipText}>View File</Text>
            </Pressable>
            <Pressable
              style={[styles.actionChip, styles.deleteChip]}
              onPress={() => handleDelete(doc)}
            >
              <Text style={styles.deleteChipText}>Delete</Text>
            </Pressable>
          </View>
        </View>
      );
    },
    [handleDelete]
  );

  const listHeader = useMemo(
    () => (
      <VendorSubScreenHeader
        title="KYC Documents"
        subtitle="Upload documents for Cloudinary & Admin verification"
        rightSlot={
          <Pressable
            style={styles.addBtn}
            onPress={() => {
              setFormError(null);
              setModalOpen(true);
            }}
          >
            <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
            <Text style={styles.addBtnText}>Upload</Text>
          </Pressable>
        }
      />
    ),
    []
  );

  const listEmpty = useMemo(
    () =>
      isLoadingDocuments ? (
        <CardListSkeleton count={3} />
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            No verification documents uploaded yet. Tap Upload to submit.
          </Text>
        </View>
      ),
    [isLoadingDocuments]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <FlatList
        data={documents}
        keyExtractor={keyExtractor}
        renderItem={renderDocumentItem}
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
                <Text style={styles.modalTitle}>Upload KYC Document</Text>
                <Pressable onPress={() => setModalOpen(false)}>
                  <Ionicons name="close" size={22} color="#6B7280" />
                </Pressable>
              </View>

              <View style={styles.chipRow}>
                {DOC_TYPES.map((t) => {
                  const active = docType === t.key;
                  return (
                    <Pressable
                      key={t.key}
                      style={[styles.typeChip, active ? styles.typeChipActive : null]}
                      onPress={() => setDocType(t.key)}
                    >
                      <Text
                        style={[
                          styles.typeChipText,
                          active ? styles.typeChipTextActive : null,
                        ]}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                style={styles.input}
                placeholder="Document Title (e.g. PAN Card Front)"
                placeholderTextColor="#9CA3AF"
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={styles.input}
                placeholder="Notes (optional)"
                placeholderTextColor="#9CA3AF"
                value={notes}
                onChangeText={setNotes}
              />

              <Pressable style={styles.pickBtn} onPress={handlePickFile}>
                <Ionicons name="image-outline" size={18} color="#2621F3" />
                <Text style={styles.pickText}>
                  {asset
                    ? `Selected: ${asset.fileName || "Document Image"}`
                    : "Choose Document Image *"}
                </Text>
              </Pressable>

              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

              <Pressable
                style={styles.saveBtn}
                onPress={handleUpload}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Upload to Cloudinary</Text>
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
    gap: 5,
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
    padding: 13,
    marginBottom: 12,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    marginBottom: 10,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: "#F3F4F6",
  },
  docMeta: { flex: 1 },
  docTitle: { fontSize: 14.5, fontWeight: "700", color: "#111827" },
  docType: { fontSize: 11.5, color: "#6B7280", marginTop: 2 },
  docNotes: { fontSize: 11.5, color: "#374151", marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 10, fontWeight: "800" },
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
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginBottom: 12,
  },
  typeChip: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#F9FAFB",
  },
  typeChipActive: { backgroundColor: "#EEF2FF", borderColor: "#2621F3" },
  typeChipText: { fontSize: 11.5, fontWeight: "600", color: "#4B5563" },
  typeChipTextActive: { color: "#2621F3", fontWeight: "700" },
  input: {
    backgroundColor: "#F3F4F6",
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: "#111827",
    marginBottom: 10,
  },
  pickBtn: {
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
  pickText: { fontSize: 12.5, fontWeight: "600", color: "#2621F3", flex: 1 },
  errorText: { fontSize: 12.5, color: "#DC2626", marginBottom: 10 },
  saveBtn: {
    backgroundColor: "#2621F3",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
  },
  saveBtnText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "700" },
});

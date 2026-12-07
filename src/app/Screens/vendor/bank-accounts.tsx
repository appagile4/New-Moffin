import { Ionicons } from "@expo/vector-icons";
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
import type { VendorBankAccount } from "@/services/vendorPortalApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  addBankAccountThunk,
  deleteBankAccountThunk,
  fetchBankAccountsThunk,
  setDefaultBankAccountThunk,
  updateBankAccountThunk,
} from "@/store/slices/vendorPortalSlice";
import { getBottomSafePadding } from "@/utils/layout";
import { confirmPlatformAction } from "@/utils/platformAlert";

export default function VendorBankAccountsScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const { bankAccounts, isSaving, isLoadingBankAccounts } = useAppSelector(
    (state) => state.vendorPortal
  );

  const [refreshing, setRefreshing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VendorBankAccount | null>(null);

  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [branchName, setBranchName] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (token) {
      void dispatch(fetchBankAccountsThunk());
    }
  }, [dispatch, token]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await dispatch(fetchBankAccountsThunk());
    setRefreshing(false);
  }, [dispatch]);

  const openAddModal = useCallback(() => {
    setEditing(null);
    setBankName("");
    setAccountNumber("");
    setIfscCode("");
    setAccountHolderName("");
    setBranchName("");
    setIsDefault(bankAccounts.length === 0);
    setFormError(null);
    setModalOpen(true);
  }, [bankAccounts.length]);

  const openEditModal = useCallback((acc: VendorBankAccount) => {
    setEditing(acc);
    setBankName(acc.bankName);
    setAccountNumber(acc.accountNumber);
    setIfscCode(acc.ifscCode);
    setAccountHolderName(acc.accountHolderName);
    setBranchName(acc.branchName);
    setIsDefault(acc.isDefault);
    setFormError(null);
    setModalOpen(true);
  }, []);

  const handleSave = async () => {
    if (
      !bankName.trim() ||
      !accountNumber.trim() ||
      !ifscCode.trim() ||
      !accountHolderName.trim() ||
      !branchName.trim()
    ) {
      setFormError("All bank account fields are required.");
      return;
    }

    try {
      if (editing) {
        await dispatch(
          updateBankAccountThunk({
            bankAccountId: editing.id,
            payload: {
              bankName: bankName.trim(),
              accountNumber: accountNumber.trim(),
              ifscCode: ifscCode.trim().toUpperCase(),
              accountHolderName: accountHolderName.trim(),
              branchName: branchName.trim(),
              isDefault,
            },
          })
        ).unwrap();
      } else {
        await dispatch(
          addBankAccountThunk({
            bankName: bankName.trim(),
            accountNumber: accountNumber.trim(),
            ifscCode: ifscCode.trim().toUpperCase(),
            accountHolderName: accountHolderName.trim(),
            branchName: branchName.trim(),
            isDefault,
          })
        ).unwrap();
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        typeof err === "string" ? err : "Could not save bank account."
      );
    }
  };

  const handleDelete = useCallback(
    (acc: VendorBankAccount) => {
      confirmPlatformAction({
        title: "Delete Bank Account",
        message: `Remove ${acc.bankName} (${acc.accountNumber})?`,
        confirmLabel: "Delete",
        destructive: true,
        onConfirm: () => {
          void dispatch(deleteBankAccountThunk(acc.id));
        },
      });
    },
    [dispatch]
  );

  const keyExtractor = useCallback((item: VendorBankAccount) => item.id, []);

  const contentContainerStyle = useMemo(
    () => [styles.scrollContent, { paddingBottom: getBottomSafePadding(insets) }],
    [insets]
  );

  const renderBankAccountItem = useCallback(
    ({ item: acc }: { item: VendorBankAccount }) => (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.bankTitleWrap}>
            <Text style={styles.bankName}>{acc.bankName}</Text>
            <Text style={styles.accNumber}>
              A/C: {acc.accountNumber} • IFSC: {acc.ifscCode}
            </Text>
          </View>
          {acc.isDefault ? (
            <View style={styles.defaultPill}>
              <Text style={styles.defaultText}>DEFAULT</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.metaText}>
          Holder: {acc.accountHolderName} • Branch: {acc.branchName}
        </Text>

        <View style={styles.actionsRow}>
          {!acc.isDefault ? (
            <Pressable
              style={styles.actionChip}
              onPress={() => void dispatch(setDefaultBankAccountThunk(acc.id))}
            >
              <Text style={styles.actionChipText}>Set Default</Text>
            </Pressable>
          ) : null}
          <Pressable
            style={styles.actionChip}
            onPress={() => openEditModal(acc)}
          >
            <Text style={styles.actionChipText}>Edit</Text>
          </Pressable>
          <Pressable
            style={[styles.actionChip, styles.deleteChip]}
            onPress={() => handleDelete(acc)}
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
        title="Bank Accounts"
        subtitle="Manage payout & settlement accounts"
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
      isLoadingBankAccounts ? (
        <CardListSkeleton count={3} />
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            No bank accounts added yet. Tap Add to register one.
          </Text>
        </View>
      ),
    [isLoadingBankAccounts]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <FlatList
        data={bankAccounts}
        keyExtractor={keyExtractor}
        renderItem={renderBankAccountItem}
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
                  {editing ? "Edit Bank Account" : "Add Bank Account"}
                </Text>
                <Pressable onPress={() => setModalOpen(false)}>
                  <Ionicons name="close" size={22} color="#6B7280" />
                </Pressable>
              </View>

              <TextInput
                style={styles.input}
                placeholder="Bank Name (e.g. HDFC Bank)"
                placeholderTextColor="#9CA3AF"
                value={bankName}
                onChangeText={setBankName}
              />
              <TextInput
                style={styles.input}
                placeholder="Account Number"
                placeholderTextColor="#9CA3AF"
                value={accountNumber}
                onChangeText={setAccountNumber}
              />
              <TextInput
                style={styles.input}
                placeholder="IFSC / Routing Code"
                placeholderTextColor="#9CA3AF"
                autoCapitalize="characters"
                value={ifscCode}
                onChangeText={setIfscCode}
              />
              <TextInput
                style={styles.input}
                placeholder="Account Holder Name"
                placeholderTextColor="#9CA3AF"
                value={accountHolderName}
                onChangeText={setAccountHolderName}
              />
              <TextInput
                style={styles.input}
                placeholder="Branch Name"
                placeholderTextColor="#9CA3AF"
                value={branchName}
                onChangeText={setBranchName}
              />

              <Pressable
                style={styles.checkRow}
                onPress={() => setIsDefault(!isDefault)}
              >
                <Ionicons
                  name={isDefault ? "checkbox" : "square-outline"}
                  size={20}
                  color="#2621F3"
                />
                <Text style={styles.checkLabel}>Set as default bank account</Text>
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
                    {editing ? "Update Bank Account" : "Save Bank Account"}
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
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  bankTitleWrap: { flex: 1 },
  bankName: { fontSize: 15, fontWeight: "700", color: "#111827" },
  accNumber: { fontSize: 12.5, color: "#4B5563", marginTop: 2 },
  defaultPill: {
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  defaultText: { fontSize: 10.5, fontWeight: "800", color: "#15803D" },
  metaText: { fontSize: 12, color: "#6B7280", marginTop: 6, marginBottom: 10 },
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

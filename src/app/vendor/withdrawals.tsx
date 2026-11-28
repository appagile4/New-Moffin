import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { VendorSubScreenHeader } from "@/components/vendor/VendorSubScreenHeader";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  approveWithdrawalThunk,
  createWithdrawalThunk,
  fetchWithdrawalsBundleThunk,
  rejectWithdrawalThunk,
} from "@/store/slices/vendorPortalSlice";
import { formatDateTimeLabel } from "@/utils/walletMetrics";

export default function VendorWithdrawalsScreen() {
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const { withdrawals, wallet, bankAccounts, wallets, isSaving, actionPendingId } =
    useAppSelector((state) => state.vendorPortal);

  const [refreshing, setRefreshing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const [amountInput, setAmountInput] = useState("");
  const [destType, setDestType] = useState<"bank" | "wallet">("bank");
  const [isManual, setIsManual] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [manualBankName, setManualBankName] = useState("");
  const [manualAccountNumber, setManualAccountNumber] = useState("");
  const [manualIfsc, setManualIfsc] = useState("");
  const [manualHolder, setManualHolder] = useState("");
  const [manualWalletName, setManualWalletName] = useState("");
  const [manualWalletId, setManualWalletId] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (token) {
      void dispatch(fetchWithdrawalsBundleThunk());
    }
  }, [dispatch, token]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await dispatch(fetchWithdrawalsBundleThunk());
    setRefreshing(false);
  };

  const openModal = () => {
    const defaultBank =
      bankAccounts.find((b) => b.isDefault) || bankAccounts[0] || null;
    const defaultWallet =
      wallets.find((w) => w.isDefault) || wallets[0] || null;
    setDestType("bank");
    setIsManual(!defaultBank && !defaultWallet);
    setSelectedId(defaultBank?.id || defaultWallet?.id || "");
    setAmountInput("");
    setNotes("");
    setFormError(null);
    setModalOpen(true);
  };

  const handleCreate = async () => {
    const amount = Number.parseFloat(amountInput.replace(/,/g, "").trim());
    if (!Number.isFinite(amount) || amount < 25000) {
      setFormError("Minimum commission withdrawal amount is ₹25,000.");
      return;
    }

    const payload: Parameters<typeof createWithdrawalThunk>[0] = {
      amount,
      destinationType: destType,
      isManualDestination: isManual,
      notes: notes.trim() || undefined,
    };

    if (!isManual) {
      if (!selectedId) {
        setFormError(
          `Select a saved ${destType} account or switch to Manual.`
        );
        return;
      }
      payload.selectedAccountId = selectedId;
    } else if (destType === "bank") {
      if (
        !manualBankName.trim() ||
        !manualAccountNumber.trim() ||
        !manualIfsc.trim() ||
        !manualHolder.trim()
      ) {
        setFormError("All manual bank fields are required.");
        return;
      }
      payload.destinationDetails = {
        bankName: manualBankName.trim(),
        accountNumber: manualAccountNumber.trim(),
        ifscCode: manualIfsc.trim().toUpperCase(),
        accountHolderName: manualHolder.trim(),
      };
    } else {
      if (!manualWalletName.trim() || !manualWalletId.trim()) {
        setFormError("Wallet Name and UPI ID are required.");
        return;
      }
      payload.destinationDetails = {
        walletName: manualWalletName.trim(),
        walletId: manualWalletId.trim(),
      };
    }

    try {
      await dispatch(createWithdrawalThunk(payload)).unwrap();
      setModalOpen(false);
    } catch (err) {
      setFormError(
        typeof err === "string"
          ? err
          : "Could not submit withdrawal request."
      );
    }
  };

  const handleApprove = async (withdrawalId: string) => {
    try {
      await dispatch(approveWithdrawalThunk(withdrawalId)).unwrap();
      Alert.alert(
        "Withdrawal Confirmed",
        "Commission deduction settled cleanly."
      );
    } catch (err) {
      Alert.alert(
        "Failed",
        typeof err === "string" ? err : "Could not approve withdrawal."
      );
    }
  };

  const handleReject = async (withdrawalId: string) => {
    try {
      await dispatch(rejectWithdrawalThunk({ withdrawalId })).unwrap();
      Alert.alert(
        "Marked Rejected",
        "Withdrawal rejected. No commission was deducted."
      );
    } catch (err) {
      Alert.alert(
        "Failed",
        typeof err === "string" ? err : "Could not reject withdrawal."
      );
    }
  };

  const savedChoices = destType === "bank" ? bankAccounts : wallets;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      >
        <VendorSubScreenHeader
          title="Commission Withdrawals"
          subtitle="Min payout ₹25,000 from commission wallet"
          rightSlot={
            <Pressable style={styles.addBtn} onPress={openModal}>
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.addBtnText}>Request</Text>
            </Pressable>
          }
        />

        <View style={styles.summaryCard}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Commission Balance</Text>
            <Text style={styles.summaryVal}>
              ₹ {(wallet?.commissionBalance ?? 0).toLocaleString("en-IN")}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Total Withdrawn</Text>
            <Text style={styles.summaryVal}>
              ₹ {(wallet?.totalWithdrawn ?? 0).toLocaleString("en-IN")}
            </Text>
          </View>
        </View>

        {withdrawals.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No commission withdrawal requests yet.
            </Text>
          </View>
        ) : (
          withdrawals.map((item) => {
            const badge =
              item.status === "APPROVED"
                ? { bg: "#DCFCE7", text: "#15803D" }
                : item.status === "REJECTED"
                  ? { bg: "#FEE2E2", text: "#DC2626" }
                  : { bg: "#FEF3C7", text: "#B45309" };

            const busy =
              actionPendingId === item.withdrawalId ||
              actionPendingId === item.id;

            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View>
                    <Text style={styles.wthCode}>{item.withdrawalId}</Text>
                    <Text style={styles.amountText}>
                      ₹ {item.amount.toLocaleString("en-IN")}
                    </Text>
                  </View>
                  <View
                    style={[styles.statusBadge, { backgroundColor: badge.bg }]}
                  >
                    <Text style={[styles.statusText, { color: badge.text }]}>
                      {item.status.replace(/_/g, " ")}
                    </Text>
                  </View>
                </View>

                <Text style={styles.metaText}>
                  To: {item.destinationType.toUpperCase()} •{" "}
                  {formatDateTimeLabel(item.createdAt)}
                </Text>

                {item.adminPaymentDetails?.transactionId ? (
                  <Text style={styles.utrInfo}>
                    Admin UTR: {item.adminPaymentDetails.transactionId}
                    {item.adminPaymentDetails.adminNotes
                      ? ` • ${item.adminPaymentDetails.adminNotes}`
                      : ""}
                  </Text>
                ) : null}

                {item.status === "PAYMENT_SENT_BY_ADMIN" ? (
                  <View style={styles.confirmRow}>
                    <Pressable
                      style={[styles.confirmBtn, styles.approveBtn]}
                      disabled={busy}
                      onPress={() => handleApprove(item.withdrawalId)}
                    >
                      <Text style={styles.confirmBtnText}>
                        {busy ? "Processing..." : "Confirm Received"}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.confirmBtn, styles.rejectBtn]}
                      disabled={busy}
                      onPress={() => handleReject(item.withdrawalId)}
                    >
                      <Text style={styles.confirmBtnText}>Reject</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModalOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Request Commission Payout</Text>
              <Pressable onPress={() => setModalOpen(false)}>
                <Ionicons name="close" size={22} color="#6B7280" />
              </Pressable>
            </View>

            <TextInput
              style={styles.input}
              placeholder="Amount (Min ₹25,000)"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              value={amountInput}
              onChangeText={setAmountInput}
            />

            <View style={styles.chipRow}>
              {(["bank", "wallet"] as const).map((t) => (
                <Pressable
                  key={t}
                  style={[
                    styles.choiceChip,
                    destType === t ? styles.choiceChipActive : null,
                  ]}
                  onPress={() => {
                    setDestType(t);
                    setSelectedId("");
                  }}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      destType === t ? styles.choiceChipTextActive : null,
                    ]}
                  >
                    {t === "bank" ? "Bank Account" : "UPI / Wallet"}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              style={styles.modeToggleRow}
              onPress={() => setIsManual(!isManual)}
            >
              <Ionicons
                name={isManual ? "checkbox" : "square-outline"}
                size={19}
                color="#2621F3"
              />
              <Text style={styles.modeToggleText}>
                Enter destination manually
              </Text>
            </Pressable>

            {!isManual ? (
              savedChoices.length === 0 ? (
                <Text style={styles.emptySavedText}>
                  No saved {destType} found. Toggle manual entry above.
                </Text>
              ) : (
                <ScrollView style={styles.savedList}>
                  {savedChoices.map((entry) => {
                    const active = selectedId === entry.id;
                    const label =
                      "bankName" in entry
                        ? `${entry.bankName} • ${entry.accountNumber}`
                        : `${entry.walletName} • ${entry.walletId}`;
                    return (
                      <Pressable
                        key={entry.id}
                        style={[
                          styles.savedRow,
                          active ? styles.savedRowActive : null,
                        ]}
                        onPress={() => setSelectedId(entry.id)}
                      >
                        <Ionicons
                          name={active ? "radio-button-on" : "radio-button-off"}
                          size={18}
                          color={active ? "#2621F3" : "#6B7280"}
                        />
                        <Text style={styles.savedRowText}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )
            ) : destType === "bank" ? (
              <>
                <TextInput
                  style={styles.input}
                  placeholder="Bank Name"
                  placeholderTextColor="#9CA3AF"
                  value={manualBankName}
                  onChangeText={setManualBankName}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Account Number"
                  placeholderTextColor="#9CA3AF"
                  value={manualAccountNumber}
                  onChangeText={setManualAccountNumber}
                />
                <TextInput
                  style={styles.input}
                  placeholder="IFSC Code"
                  placeholderTextColor="#9CA3AF"
                  autoCapitalize="characters"
                  value={manualIfsc}
                  onChangeText={setManualIfsc}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Account Holder Name"
                  placeholderTextColor="#9CA3AF"
                  value={manualHolder}
                  onChangeText={setManualHolder}
                />
              </>
            ) : (
              <>
                <TextInput
                  style={styles.input}
                  placeholder="Wallet App Name"
                  placeholderTextColor="#9CA3AF"
                  value={manualWalletName}
                  onChangeText={setManualWalletName}
                />
                <TextInput
                  style={styles.input}
                  placeholder="UPI VPA / Wallet ID"
                  placeholderTextColor="#9CA3AF"
                  value={manualWalletId}
                  onChangeText={setManualWalletId}
                />
              </>
            )}

            <TextInput
              style={styles.input}
              placeholder="Notes (optional)"
              placeholderTextColor="#9CA3AF"
              value={notes}
              onChangeText={setNotes}
            />

            {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

            <Pressable
              style={styles.saveBtn}
              onPress={handleCreate}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>Submit Withdrawal</Text>
              )}
            </Pressable>
          </View>
        </View>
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
  summaryCard: {
    flexDirection: "row",
    backgroundColor: "#2621F3",
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    alignItems: "center",
  },
  summaryItem: { flex: 1 },
  summaryDivider: {
    width: 1,
    height: 36,
    backgroundColor: "rgba(255,255,255,0.28)",
    marginHorizontal: 12,
  },
  summaryLabel: { fontSize: 11.5, color: "#DBEAFE", fontWeight: "600" },
  summaryVal: { fontSize: 17, color: "#FFFFFF", fontWeight: "800", marginTop: 3 },
  emptyBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 24,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    alignItems: "center",
  },
  emptyText: { fontSize: 13, color: "#6B7280" },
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
  wthCode: { fontSize: 12.5, fontWeight: "700", color: "#4B5563" },
  amountText: { fontSize: 17, fontWeight: "800", color: "#111827", marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 10, fontWeight: "800" },
  metaText: { fontSize: 12, color: "#6B7280", marginTop: 6 },
  utrInfo: {
    fontSize: 12,
    color: "#3730A3",
    backgroundColor: "#EEF2FF",
    padding: 8,
    borderRadius: 8,
    marginTop: 8,
  },
  confirmRow: { flexDirection: "row", gap: 10, marginTop: 10 },
  confirmBtn: {
    flex: 1,
    borderRadius: 9,
    paddingVertical: 10,
    alignItems: "center",
  },
  approveBtn: { backgroundColor: "#15803D" },
  rejectBtn: { backgroundColor: "#E11D48" },
  confirmBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    maxHeight: "88%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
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
  chipRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  choiceChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 9,
    paddingVertical: 8,
    alignItems: "center",
    backgroundColor: "#F9FAFB",
  },
  choiceChipActive: { backgroundColor: "#EEF2FF", borderColor: "#2621F3" },
  choiceChipText: { fontSize: 12, fontWeight: "600", color: "#4B5563" },
  choiceChipTextActive: { color: "#2621F3", fontWeight: "700" },
  modeToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  modeToggleText: { fontSize: 12.5, fontWeight: "600", color: "#374151" },
  emptySavedText: { fontSize: 12.5, color: "#B45309", marginBottom: 10 },
  savedList: { maxHeight: 120, marginBottom: 10 },
  savedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F9FAFB",
    borderRadius: 8,
    padding: 8,
    marginBottom: 5,
  },
  savedRowActive: { backgroundColor: "#EEF2FF" },
  savedRowText: { fontSize: 12.5, color: "#111827", flex: 1 },
  errorText: { fontSize: 12.5, color: "#DC2626", marginBottom: 10 },
  saveBtn: {
    backgroundColor: "#2621F3",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
  },
  saveBtnText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "700" },
});

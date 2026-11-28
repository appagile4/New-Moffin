import { Ionicons } from "@expo/vector-icons";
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
import { VendorSubScreenHeader } from "@/components/vendor/VendorSubScreenHeader";
import type { ProfilePhotoAsset } from "@/services/vendorAuthApi";
import {
  checkTransactionIdApi,
  type TopUpRequestItem,
} from "@/services/vendorPortalApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  createTopUpThunk,
  fetchDashboardBundleThunk,
  fetchTopUpsBundleThunk,
  submitPaymentConfirmationThunk,
} from "@/store/slices/vendorPortalSlice";
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";
import { formatDateTimeLabel } from "@/utils/walletMetrics";

const METHOD_OPTIONS: ("bank" | "wallet" | "both")[] = [
  "bank",
  "wallet",
  "both",
];

export default function VendorTopUpsScreen() {
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const { destinations, topUps, isSaving } = useAppSelector(
    (state) => state.vendorPortal
  );

  const [refreshing, setRefreshing] = useState(false);
  const [includeAllCountries, setIncludeAllCountries] = useState(false);

  // Create Request Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [amountInput, setAmountInput] = useState("");
  const [method, setMethod] = useState<"bank" | "wallet" | "both">("bank");
  const [selectedDestIds, setSelectedDestIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  // Submit Proof Modal
  const [proofTarget, setProofTarget] = useState<TopUpRequestItem | null>(null);
  const [proofAmount, setProofAmount] = useState("");
  const [proofDestId, setProofDestId] = useState("");
  const [proofMethod, setProofMethod] = useState<"bank" | "wallet">("bank");
  const [utrInput, setUtrInput] = useState("");
  const [utrStatus, setUtrStatus] = useState<{
    checked: boolean;
    isUnique: boolean;
    message: string;
  } | null>(null);
  const [proofNote, setProofNote] = useState("");
  const [proofAsset, setProofAsset] = useState<ProfilePhotoAsset | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  useEffect(() => {
    if (token) {
      void dispatch(fetchTopUpsBundleThunk({ includeAllCountries }));
    }
  }, [dispatch, token, includeAllCountries]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await dispatch(fetchTopUpsBundleThunk({ includeAllCountries }));
    setRefreshing(false);
  };

  const toggleDest = (id: string) => {
    setSelectedDestIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreateTopUp = async () => {
    const parsed = Number.parseFloat(amountInput.replace(/,/g, "").trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setCreateError("Please enter a valid positive amount.");
      return;
    }

    try {
      await dispatch(
        createTopUpThunk({
          requestedAmount: parsed,
          preferredPaymentMethod: method,
          requestedDestinationIds: selectedDestIds,
          notes: notes.trim() || undefined,
        })
      ).unwrap();
      setCreateOpen(false);
      setAmountInput("");
      setSelectedDestIds([]);
      setNotes("");
      void dispatch(fetchDashboardBundleThunk());
    } catch (err) {
      setCreateError(
        typeof err === "string" ? err : "Could not create top-up request."
      );
    }
  };

  const openProofModal = (topUp: TopUpRequestItem) => {
    const allocations = topUp.adminResponse?.destinationAllocations ?? [];
    const selected = topUp.adminResponse?.selectedDestinations ?? [];
    const defaultDest =
      allocations[0]?.destinationId || selected[0] || destinations[0]?.id || "";
    const defaultType =
      allocations[0]?.type === "wallet" ||
      topUp.preferredPaymentMethod === "wallet"
        ? "wallet"
        : "bank";

    setProofTarget(topUp);
    setProofAmount(
      String(
        allocations[0]?.assignedAmount ||
          topUp.adminResponse?.approvedAmount ||
          topUp.requestedAmount
      )
    );
    setProofDestId(defaultDest);
    setProofMethod(defaultType);
    setUtrInput("");
    setUtrStatus(null);
    setProofNote("");
    setProofAsset(null);
    setProofError(null);
  };

  const handleCheckUtr = async () => {
    if (!token || !utrInput.trim()) return;
    try {
      const res = await checkTransactionIdApi(token, utrInput.trim());
      setUtrStatus({ checked: true, ...res });
    } catch (err) {
      setProofError(err instanceof Error ? err.message : "UTR check failed.");
    }
  };

  const handleSubmitProof = async () => {
    if (!proofTarget) return;
    const numPaid = Number.parseFloat(proofAmount.replace(/,/g, "").trim());
    if (!Number.isFinite(numPaid) || numPaid <= 0) {
      setProofError("Enter a valid paid amount.");
      return;
    }
    if (!proofDestId) {
      setProofError("Select the company payment destination used.");
      return;
    }
    if (!utrInput.trim()) {
      setProofError("Bank Reference / UTR Transaction ID is required.");
      return;
    }
    if (!proofAsset) {
      setProofError("Please select a payment screenshot proof.");
      return;
    }

    try {
      await dispatch(
        submitPaymentConfirmationThunk({
          topUpRequestId: proofTarget.id,
          payload: {
            amountPaid: numPaid,
            paymentDestinationId: proofDestId,
            paymentMethod: proofMethod,
            transactionId: utrInput.trim(),
            note: proofNote.trim() || undefined,
          },
          proofAsset,
        })
      ).unwrap();
      setProofTarget(null);
      void dispatch(fetchDashboardBundleThunk());
    } catch (err) {
      setProofError(
        typeof err === "string" ? err : "Could not submit payment confirmation."
      );
    }
  };

  const filteredModalDests = destinations.filter((d) =>
    method === "both" ? true : d.type === method
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      >
        <VendorSubScreenHeader
          title="Top-Up Requests"
          subtitle="Request wallet credit & submit payment proofs"
          rightSlot={
            <Pressable
              style={styles.addBtn}
              onPress={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.addBtnText}>New</Text>
            </Pressable>
          }
        />

        <View style={styles.filterBar}>
          <Text style={styles.filterInfo}>
            Destinations loaded: {destinations.length}
          </Text>
          <Pressable
            style={styles.toggleAllChip}
            onPress={() => setIncludeAllCountries(!includeAllCountries)}
          >
            <Text style={styles.toggleAllText}>
              {includeAllCountries ? "Showing Global" : "My Country Only"}
            </Text>
          </Pressable>
        </View>

        {topUps.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No top-up requests yet. Tap New to create one.
            </Text>
          </View>
        ) : (
          topUps.map((item) => {
            const isApproved =
              item.status === "COMPLETED" || item.status === "APPROVED";
            const isRejected =
              item.status === "REJECTED" || item.status === "CANCELLED";
            const badge = isApproved
              ? { bg: "#DCFCE7", text: "#15803D" }
              : isRejected
                ? { bg: "#FEE2E2", text: "#DC2626" }
                : { bg: "#FEF3C7", text: "#B45309" };

            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View>
                    <Text style={styles.topUpCode}>{item.topUpId}</Text>
                    <Text style={styles.amountText}>
                      ₹{" "}
                      {(
                        item.adminResponse?.approvedAmount ||
                        item.requestedAmount
                      ).toLocaleString("en-IN")}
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
                  Method: {item.preferredPaymentMethod.toUpperCase()} •{" "}
                  {formatDateTimeLabel(item.createdAt)}
                </Text>

                {item.adminResponse?.adminMessage ? (
                  <Text style={styles.adminNote}>
                    Admin Note: {item.adminResponse.adminMessage}
                  </Text>
                ) : null}

                {item.status === "AWAITING_PAYMENT" ? (
                  <Pressable
                    style={styles.proofActionBtn}
                    onPress={() => openProofModal(item)}
                  >
                    <Ionicons
                      name="cloud-upload-outline"
                      size={16}
                      color="#FFFFFF"
                    />
                    <Text style={styles.proofActionText}>
                      Submit Payment Proof & UTR
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Create Top-Up Modal */}
      <Modal
        visible={createOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Top-Up Request</Text>
              <Pressable onPress={() => setCreateOpen(false)}>
                <Ionicons name="close" size={22} color="#6B7280" />
              </Pressable>
            </View>

            <TextInput
              style={styles.input}
              placeholder="Requested Amount (₹ INR)"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              value={amountInput}
              onChangeText={setAmountInput}
            />

            <View style={styles.chipRow}>
              {METHOD_OPTIONS.map((opt) => (
                <Pressable
                  key={opt}
                  style={[
                    styles.choiceChip,
                    method === opt ? styles.choiceChipActive : null,
                  ]}
                  onPress={() => setMethod(opt)}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      method === opt ? styles.choiceChipTextActive : null,
                    ]}
                  >
                    {opt.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            {filteredModalDests.length > 0 ? (
              <ScrollView style={styles.destPickerList}>
                <Text style={styles.smallHeading}>
                  Preferred Company Destinations (Optional)
                </Text>
                {filteredModalDests.slice(0, 8).map((dest) => {
                  const chosen = selectedDestIds.includes(dest.id);
                  return (
                    <Pressable
                      key={dest.id}
                      style={[
                        styles.destRow,
                        chosen ? styles.destRowActive : null,
                      ]}
                      onPress={() => toggleDest(dest.id)}
                    >
                      <Ionicons
                        name={chosen ? "checkbox" : "square-outline"}
                        size={18}
                        color={chosen ? "#2621F3" : "#6B7280"}
                      />
                      <Text style={styles.destRowText} numberOfLines={1}>
                        {dest.name} ({dest.type.toUpperCase()})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <TextInput
              style={styles.input}
              placeholder="Notes (optional)"
              placeholderTextColor="#9CA3AF"
              value={notes}
              onChangeText={setNotes}
            />

            {createError ? (
              <Text style={styles.errorText}>{createError}</Text>
            ) : null}

            <Pressable
              style={styles.saveBtn}
              onPress={handleCreateTopUp}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>Submit Top-Up Request</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Submit Payment Proof Modal */}
      <Modal
        visible={Boolean(proofTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setProofTarget(null)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Submit Payment Proof ({proofTarget?.topUpId})
              </Text>
              <Pressable onPress={() => setProofTarget(null)}>
                <Ionicons name="close" size={22} color="#6B7280" />
              </Pressable>
            </View>

            <TextInput
              style={styles.input}
              placeholder="Amount Paid (₹ INR)"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              value={proofAmount}
              onChangeText={setProofAmount}
            />

            <View style={styles.utrRow}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder="Transaction ID / UTR Reference *"
                placeholderTextColor="#9CA3AF"
                value={utrInput}
                onChangeText={(txt) => {
                  setUtrInput(txt);
                  setUtrStatus(null);
                }}
              />
              <Pressable style={styles.checkUtrBtn} onPress={handleCheckUtr}>
                <Text style={styles.checkUtrText}>Verify UTR</Text>
              </Pressable>
            </View>

            {utrStatus ? (
              <Text
                style={[
                  styles.utrMsg,
                  { color: utrStatus.isUnique ? "#15803D" : "#DC2626" },
                ]}
              >
                {utrStatus.message}
              </Text>
            ) : null}

            {proofTarget?.adminResponse?.destinationAllocations?.length ? (
              <ScrollView style={styles.destPickerList}>
                <Text style={styles.smallHeading}>
                  Assigned Company Destination *
                </Text>
                {proofTarget.adminResponse.destinationAllocations.map(
                  (alloc) => {
                    const active = proofDestId === alloc.destinationId;
                    return (
                      <Pressable
                        key={alloc.destinationId}
                        style={[
                          styles.destRow,
                          active ? styles.destRowActive : null,
                        ]}
                        onPress={() => {
                          setProofDestId(alloc.destinationId);
                          if (alloc.type) setProofMethod(alloc.type);
                        }}
                      >
                        <Ionicons
                          name={active ? "radio-button-on" : "radio-button-off"}
                          size={18}
                          color={active ? "#2621F3" : "#6B7280"}
                        />
                        <Text style={styles.destRowText} numberOfLines={1}>
                          {alloc.destinationName || alloc.destinationId} (₹
                          {alloc.assignedAmount ?? proofAmount})
                        </Text>
                      </Pressable>
                    );
                  }
                )}
              </ScrollView>
            ) : null}

            <TextInput
              style={styles.input}
              placeholder="Payment Note (optional)"
              placeholderTextColor="#9CA3AF"
              value={proofNote}
              onChangeText={setProofNote}
            />

            <Pressable
              style={styles.pickBtn}
              onPress={async () => {
                const picked = await pickProfilePhotoAsset();
                if (picked) {
                  setProofAsset(picked);
                  setProofError(null);
                }
              }}
            >
              <Ionicons name="image-outline" size={18} color="#2621F3" />
              <Text style={styles.pickText}>
                {proofAsset
                  ? `Screenshot Ready: ${proofAsset.fileName || "Attached"}`
                  : "Pick Payment Receipt Screenshot *"}
              </Text>
            </Pressable>

            {proofError ? (
              <Text style={styles.errorText}>{proofError}</Text>
            ) : null}

            <Pressable
              style={styles.saveBtn}
              onPress={handleSubmitProof}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>Confirm Payment Submission</Text>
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
  filterBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  filterInfo: { fontSize: 12, color: "#6B7280", fontWeight: "600" },
  toggleAllChip: {
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  toggleAllText: { fontSize: 11.5, fontWeight: "700", color: "#2621F3" },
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
  topUpCode: { fontSize: 12.5, fontWeight: "700", color: "#4B5563" },
  amountText: { fontSize: 17, fontWeight: "800", color: "#111827", marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 10, fontWeight: "800" },
  metaText: { fontSize: 12, color: "#6B7280", marginTop: 6 },
  adminNote: {
    fontSize: 12,
    color: "#3730A3",
    backgroundColor: "#EEF2FF",
    padding: 8,
    borderRadius: 8,
    marginTop: 8,
  },
  proofActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#15803D",
    borderRadius: 10,
    paddingVertical: 10,
    marginTop: 10,
  },
  proofActionText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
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
    maxHeight: "86%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  modalTitle: { fontSize: 16, fontWeight: "700", color: "#111827", flex: 1 },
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
  smallHeading: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    marginBottom: 6,
  },
  destPickerList: { maxHeight: 135, marginBottom: 10 },
  destRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 9,
    borderRadius: 8,
    backgroundColor: "#F9FAFB",
    marginBottom: 5,
  },
  destRowActive: { backgroundColor: "#EEF2FF" },
  destRowText: { fontSize: 12.5, color: "#111827", flex: 1 },
  utrRow: { flexDirection: "row", gap: 8, marginBottom: 10, alignItems: "center" },
  checkUtrBtn: {
    backgroundColor: "#111827",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 10,
  },
  checkUtrText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  utrMsg: { fontSize: 12, fontWeight: "600", marginBottom: 8 },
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

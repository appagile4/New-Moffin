import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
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
import { VendorSubScreenHeader } from "@/components/vendor/VendorSubScreenHeader";
import { subscribeVendorRealtime } from "@/services/socketClient";
import type { ProfilePhotoAsset } from "@/services/vendorAuthApi";
import {
  confirmVendorReceiptSupportApi,
  createVendorSupportTicketApi,
  fetchVendorFinancialRefsApi,
  fetchVendorTicketsApi,
  type MobileFinancialReconciliation,
  type MobileSupportRefs,
  type MobileSupportTicket,
} from "@/services/vendorSupportApi";
import { useAppSelector } from "@/store/hooks";
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";
import { getBottomSafePadding } from "@/utils/layout";
import { showPlatformAlert } from "@/utils/platformAlert";

const VENDOR_CATEGORIES = [
  { key: "PAYMENT_NOT_RECEIVED", label: "Payment Not Received" },
  { key: "PAYMENT_PROOF_ISSUE", label: "Payment Proof" },
  { key: "TRANSACTION_DISPUTE", label: "Dispute / Commission" },
  { key: "ORDER_DISPUTE", label: "Order Dispute" },
  { key: "ACCOUNT_VERIFICATION", label: "KYC Review" },
  { key: "CUSTOMER_COMPLAINT", label: "Customer Complaint" },
  { key: "PLATFORM_TECHNICAL_ISSUE", label: "Technical" },
  { key: "OTHER", label: "Other" },
];

export default function VendorSupportScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAppSelector((state) => state.vendorAuth);

  const [tickets, setTickets] = useState<MobileSupportTicket[]>([]);
  const [refs, setRefs] = useState<MobileSupportRefs | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [category, setCategory] = useState("PAYMENT_NOT_RECEIVED");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [linkedRefType, setLinkedRefType] = useState<"none" | "topup" | "withdrawal">(
    "none"
  );
  const [linkedRefId, setLinkedRefId] = useState("");
  const [attachments, setAttachments] = useState<ProfilePhotoAsset[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [disputeModalItem, setDisputeModalItem] =
    useState<MobileFinancialReconciliation | null>(null);
  const [disputeNote, setDisputeNote] = useState("");

  const loadSupportData = useCallback(
    async (isRefresh = false) => {
      if (!token) return;
      if (isRefresh) setRefreshing(true);
      try {
        const [tktRes, refRes] = await Promise.all([
          fetchVendorTicketsApi(token),
          fetchVendorFinancialRefsApi(token),
        ]);
        setTickets(tktRes.tickets);
        setRefs(refRes);
      } catch (err) {
        showPlatformAlert(
          "Support Desk",
          err instanceof Error ? err.message : "Failed to load support data."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.all([fetchVendorTicketsApi(token), fetchVendorFinancialRefsApi(token)])
      .then(([tktRes, refRes]) => {
        if (!active) return;
        setTickets(tktRes.tickets);
        setRefs(refRes);
      })
      .catch((err) => {
        if (!active) return;
        showPlatformAlert(
          "Support Desk",
          err instanceof Error ? err.message : "Failed to load support data."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    return subscribeVendorRealtime(
      ["support_ticket:updated", "financial_audit:updated", "conversation_updated"],
      () => {
        void loadSupportData(false);
      }
    );
  }, [loadSupportData]);

  const handleAttachProof = async () => {
    const picked = await pickProfilePhotoAsset();
    if (picked) {
      setAttachments((prev) => [...prev, picked].slice(0, 5));
    }
  };

  const handleSubmitTicket = async () => {
    if (!token) return;
    if (title.trim().length < 3 || description.trim().length < 5) {
      showPlatformAlert(
        "Required Details",
        "Enter a brief subject and detailed description."
      );
      return;
    }
    setSubmitting(true);
    try {
      await createVendorSupportTicketApi(token, {
        category,
        title: title.trim(),
        description: description.trim(),
        relatedTopUpId:
          linkedRefType === "topup" && linkedRefId ? linkedRefId : undefined,
        relatedWithdrawalId:
          linkedRefType === "withdrawal" && linkedRefId
            ? linkedRefId
            : undefined,
        attachments,
      });
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setAttachments([]);
      setLinkedRefType("none");
      setLinkedRefId("");
      showPlatformAlert(
        "Ticket Logged",
        "Your complaint has been routed to the Mofinn Vendor Support Desk."
      );
      await loadSupportData(false);
    } catch (err) {
      showPlatformAlert(
        "Error",
        err instanceof Error ? err.message : "Could not submit ticket."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReceipt = async (
    recon: MobileFinancialReconciliation,
    confirmed: boolean,
    reason?: string
  ) => {
    if (!token) return;
    try {
      await confirmVendorReceiptSupportApi(token, recon.id, confirmed, reason);
      setDisputeModalItem(null);
      setDisputeNote("");
      showPlatformAlert(
        confirmed ? "Receipt Confirmed" : "Dispute Submitted",
        confirmed
          ? "Thank you. Payment confirmation is recorded in the financial audit trail."
          : "Discrepancy reported to Mofinn Financial Operations."
      );
      await loadSupportData(false);
    } catch (err) {
      showPlatformAlert(
        "Error",
        err instanceof Error ? err.message : "Failed to submit confirmation."
      );
    }
  };

  const awaitingConfirmation = (refs?.reconciliations || []).filter(
    (r) =>
      r.financialStatus === "PAYMENT_SENT" ||
      r.financialStatus === "AWAITING_VENDOR_CONFIRMATION"
  );

  const renderHeader = () => (
    <View style={styles.headerContent}>
      <Pressable
        style={styles.chatHeroBtn}
        onPress={() => router.push("/Screens/vendor/support-chat")}
      >
        <View style={styles.chatHeroIcon}>
          <Ionicons name="chatbubbles-outline" size={22} color="#FFFFFF" />
        </View>
        <View style={styles.chatHeroTextWrap}>
          <Text style={styles.chatHeroTitle}>Live Support Chat</Text>
          <Text style={styles.chatHeroSubtitle}>
            Real-time chat with Mofinn Vendor Support &amp; Finance Desk
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#C7D2FE" />
      </Pressable>

      <View style={styles.actionsRow}>
        <Pressable
          style={styles.newTicketBtn}
          onPress={() => setCreateOpen(true)}
        >
          <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
          <Text style={styles.newTicketBtnText}>Raise Complaint / Dispute</Text>
        </Pressable>
      </View>

      {awaitingConfirmation.length > 0 && (
        <View style={styles.reconSection}>
          <Text style={styles.sectionHeading}>
            PAYOUT RECEIPT CONFIRMATIONS ({awaitingConfirmation.length})
          </Text>
          {awaitingConfirmation.map((item) => (
            <View key={item.id} style={styles.reconCard}>
              <View style={styles.reconRow}>
                <Text style={styles.reconCode}>{item.referenceCode}</Text>
                <Text style={styles.reconAmount}>
                  ₹{(item.requestedAmount ?? 0).toLocaleString("en-IN")}
                </Text>
              </View>
              {item.transactionReference ? (
                <Text style={styles.reconRef}>
                  UTR / Ref: {item.transactionReference}
                </Text>
              ) : null}
              <View style={styles.reconActions}>
                <Pressable
                  style={styles.confirmBtn}
                  onPress={() => void handleConfirmReceipt(item, true)}
                >
                  <Text style={styles.confirmBtnText}>Confirm Received</Text>
                </Pressable>
                <Pressable
                  style={styles.disputeBtn}
                  onPress={() => setDisputeModalItem(item)}
                >
                  <Text style={styles.disputeBtnText}>Report Discrepancy</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.sectionHeading}>MY SUPPORT TICKETS ({tickets.length})</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.topHeaderPad}>
        <VendorSubScreenHeader
          title="Vendor Support Desk"
          subtitle="Tickets, live chat & payout confirmations"
        />
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#2621F3" />
          <Text style={styles.mutedText}>Loading support workspace...</Text>
        </View>
      ) : (
        <FlatList
          data={tickets}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={renderHeader}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadSupportData(true)}
            />
          }
          contentContainerStyle={[
            styles.listContainer,
            { paddingBottom: getBottomSafePadding(insets, 32) },
          ]}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Ionicons name="shield-checkmark-outline" size={32} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No open complaints</Text>
              <Text style={styles.mutedText}>
                Use “Raise Complaint” or “Live Support Chat” whenever you need help.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              style={styles.ticketCard}
              onPress={() => {
                if (item.conversation?.id) {
                  router.push({
                    pathname: "/Screens/vendor/support-chat",
                    params: {
                      conversationId: item.conversation.id,
                      ticketId: item.id,
                    },
                  });
                }
              }}
            >
              <View style={styles.ticketTop}>
                <Text style={styles.ticketNumber}>{item.ticketNumber}</Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {item.status.replace(/_/g, " ")}
                  </Text>
                </View>
              </View>
              <Text style={styles.ticketTitle} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.ticketMeta}>
                {item.category.replace(/_/g, " ")} •{" "}
                {new Date(item.createdAt).toLocaleDateString()}
              </Text>
            </Pressable>
          )}
        />
      )}

      {/* Create Ticket Modal */}
      <Modal
        visible={createOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setCreateOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Raise Support Complaint</Text>
              <Pressable onPress={() => setCreateOpen(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.inputLabel}>Category</Text>
              <View style={styles.chipWrap}>
                {VENDOR_CATEGORIES.map((c) => (
                  <Pressable
                    key={c.key}
                    onPress={() => setCategory(c.key)}
                    style={[
                      styles.chip,
                      category === c.key ? styles.chipActive : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        category === c.key ? styles.chipTextActive : null,
                      ]}
                    >
                      {c.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {(refs?.topUps?.length || refs?.withdrawals?.length) ? (
                <>
                  <Text style={styles.inputLabel}>Link Transaction (Optional)</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.refScroll}
                  >
                    <Pressable
                      onPress={() => {
                        setLinkedRefType("none");
                        setLinkedRefId("");
                      }}
                      style={[
                        styles.chip,
                        linkedRefType === "none" ? styles.chipActive : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          linkedRefType === "none" ? styles.chipTextActive : null,
                        ]}
                      >
                        None
                      </Text>
                    </Pressable>
                    {(refs?.topUps || []).slice(0, 6).map((t) => (
                      <Pressable
                        key={t.id}
                        onPress={() => {
                          setLinkedRefType("topup");
                          setLinkedRefId(t.id);
                        }}
                        style={[
                          styles.chip,
                          linkedRefId === t.id ? styles.chipActive : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            linkedRefId === t.id ? styles.chipTextActive : null,
                          ]}
                        >
                          {t.topUpId}
                        </Text>
                      </Pressable>
                    ))}
                    {(refs?.withdrawals || []).slice(0, 6).map((w) => (
                      <Pressable
                        key={w.id}
                        onPress={() => {
                          setLinkedRefType("withdrawal");
                          setLinkedRefId(w.id);
                        }}
                        style={[
                          styles.chip,
                          linkedRefId === w.id ? styles.chipActive : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            linkedRefId === w.id ? styles.chipTextActive : null,
                          ]}
                        >
                          {w.withdrawalId}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </>
              ) : null}

              <Text style={styles.inputLabel}>Subject *</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. Top-up UTR not credited yet"
                style={styles.input}
              />

              <Text style={styles.inputLabel}>Description *</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Share UTR, exact amount, and timestamp..."
                multiline
                numberOfLines={4}
                style={[styles.input, styles.textArea]}
              />

              <Pressable style={styles.attachBtn} onPress={() => void handleAttachProof()}>
                <Ionicons name="attach-outline" size={18} color="#2621F3" />
                <Text style={styles.attachText}>
                  {attachments.length > 0
                    ? `${attachments.length} file(s) attached`
                    : "Attach Payment Proof / Screenshot"}
                </Text>
              </Pressable>

              <Pressable
                disabled={submitting}
                onPress={() => void handleSubmitTicket()}
                style={[styles.submitBtn, submitting ? styles.disabledBtn : null]}
              >
                <Text style={styles.submitBtnText}>
                  {submitting ? "Submitting..." : "Submit Complaint"}
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Receipt Discrepancy Modal */}
      <Modal
        visible={Boolean(disputeModalItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setDisputeModalItem(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Dispute Receipt ({disputeModalItem?.referenceCode})
            </Text>
            <TextInput
              value={disputeNote}
              onChangeText={setDisputeNote}
              placeholder="Explain discrepancy (amount not received, partial credit, wrong account)..."
              multiline
              numberOfLines={3}
              style={[styles.input, styles.textArea, { marginTop: 12 }]}
            />
            <View style={styles.reconActions}>
              <Pressable
                style={styles.disputeBtn}
                onPress={() => setDisputeModalItem(null)}
              >
                <Text style={styles.disputeBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.confirmBtn}
                onPress={() =>
                  disputeModalItem &&
                  void handleConfirmReceipt(disputeModalItem, false, disputeNote)
                }
              >
                <Text style={styles.confirmBtnText}>Submit Dispute</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F8FAFC" },
  topHeaderPad: { paddingHorizontal: 16, paddingTop: 6 },
  centerState: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  listContainer: { paddingHorizontal: 16, gap: 10 },
  headerContent: { gap: 12, marginBottom: 4 },
  chatHeroBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0F172A",
    borderRadius: 16,
    padding: 15,
    gap: 12,
  },
  chatHeroIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#2621F3",
    alignItems: "center",
    justifyContent: "center",
  },
  chatHeroTextWrap: { flex: 1 },
  chatHeroTitle: { fontSize: 15, fontWeight: "700", color: "#FFFFFF" },
  chatHeroSubtitle: { fontSize: 12, color: "#CBD5E1", marginTop: 2 },
  actionsRow: { flexDirection: "row" },
  newTicketBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#2621F3",
    borderRadius: 14,
    paddingVertical: 13,
  },
  newTicketBtnText: { fontSize: 13.5, fontWeight: "700", color: "#FFFFFF" },
  sectionHeading: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.7,
    color: "#64748B",
    marginTop: 4,
  },
  reconSection: { gap: 8 },
  reconCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 13,
    gap: 6,
  },
  reconRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  reconCode: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  reconAmount: { fontSize: 14, fontWeight: "700", color: "#15803D" },
  reconRef: { fontSize: 12, color: "#475569" },
  reconActions: { flexDirection: "row", gap: 8, marginTop: 6 },
  confirmBtn: {
    flex: 1,
    backgroundColor: "#0F172A",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  confirmBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  disputeBtn: {
    flex: 1,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  disputeBtnText: { color: "#B91C1C", fontSize: 12, fontWeight: "700" },
  ticketCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    gap: 5,
  },
  ticketTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  ticketNumber: { fontSize: 12, fontWeight: "700", color: "#2621F3" },
  badge: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: { fontSize: 10, fontWeight: "700", color: "#334155" },
  ticketTitle: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  ticketMeta: { fontSize: 11.5, color: "#64748B" },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 28,
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: { fontSize: 14, fontWeight: "700", color: "#1E293B" },
  mutedText: { fontSize: 12, color: "#64748B", textAlign: "center" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    maxHeight: "88%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  modalTitle: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  inputLabel: { fontSize: 12, fontWeight: "700", color: "#334155", marginTop: 10, marginBottom: 6 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  refScroll: { flexDirection: "row", marginBottom: 4 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    paddingHorizontal: 11,
    paddingVertical: 6,
    marginRight: 6,
  },
  chipActive: { backgroundColor: "#0F172A", borderColor: "#0F172A" },
  chipText: { fontSize: 11.5, fontWeight: "600", color: "#475569" },
  chipTextActive: { color: "#FFFFFF" },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
  },
  textArea: { minHeight: 88, textAlignVertical: "top" },
  attachBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#C7D2FE",
    backgroundColor: "#EEF2FF",
    borderRadius: 12,
    paddingVertical: 11,
  },
  attachText: { fontSize: 12.5, fontWeight: "700", color: "#2621F3" },
  submitBtn: {
    marginTop: 14,
    backgroundColor: "#0F172A",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  disabledBtn: { opacity: 0.5 },
  submitBtnText: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "700" },
});

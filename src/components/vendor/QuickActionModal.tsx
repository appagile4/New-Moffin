import { Feather, Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  addQuickTransaction,
  type TransactionType,
} from "@/store/slices/vendorWalletSlice";

interface QuickActionModalProps {
  actionType: TransactionType | null;
  onClose: () => void;
}

const ACTION_META: Record<
  TransactionType,
  { title: string; subtitle: string; color: string; buttonLabel: string }
> = {
  topup: {
    title: "New Top-up",
    subtitle: "Add funds directly into your local dashboard wallet preview.",
    color: "#15803D",
    buttonLabel: "Submit Top-up",
  },
  deposit: {
    title: "New Deposit Request",
    subtitle: "Creates a pending deposit entry with Approve/Reject actions.",
    color: "#1D4ED8",
    buttonLabel: "Create Deposit",
  },
  withdraw: {
    title: "New Withdraw Request",
    subtitle: "Creates a pending withdrawal entry with Approve/Reject actions.",
    color: "#7E22CE",
    buttonLabel: "Request Withdraw",
  },
  transfer: {
    title: "Wallet Transfer",
    subtitle: "Record a quick wallet-to-wallet transfer locally.",
    color: "#EA580C",
    buttonLabel: "Send Transfer",
  },
};

export const QuickActionModal: React.FC<QuickActionModalProps> = ({
  actionType,
  onClose,
}) => {
  const dispatch = useAppDispatch();
  const commissionRate = useAppSelector(
    (state) => state.vendorAuth.vendor?.effectiveCommissionRate ?? 1
  );

  const [partyName, setPartyName] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!actionType) return null;
  const meta = ACTION_META[actionType];

  const handleClose = () => {
    setPartyName("");
    setAmountInput("");
    setError(null);
    onClose();
  };

  const handleSubmit = () => {
    const parsedAmount = Number.parseFloat(amountInput.replace(/,/g, "").trim());
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Please enter a valid positive USD amount.");
      return;
    }

    dispatch(
      addQuickTransaction({
        type: actionType,
        partyName: partyName.trim() || "John Dow",
        amountUsd: Number(parsedAmount.toFixed(2)),
        commissionRate,
      })
    );
    handleClose();
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={[styles.iconBadge, { backgroundColor: meta.color }]}>
              {actionType === "transfer" ? (
                <Ionicons name="swap-horizontal" size={18} color="#FFFFFF" />
              ) : (
                <Feather
                  name={
                    actionType === "topup"
                      ? "arrow-up"
                      : actionType === "deposit"
                        ? "arrow-down"
                        : "arrow-up-right"
                  }
                  size={18}
                  color="#FFFFFF"
                />
              )}
            </View>
            <View style={styles.titleWrap}>
              <Text style={styles.title}>{meta.title}</Text>
              <Text style={styles.subtitle}>{meta.subtitle}</Text>
            </View>
            <Pressable onPress={handleClose} hitSlop={8}>
              <Ionicons name="close" size={22} color="#6B7280" />
            </Pressable>
          </View>

          <Text style={styles.inputLabel}>Party / Reference Name</Text>
          <TextInput
            style={styles.input}
            value={partyName}
            onChangeText={(text) => {
              setPartyName(text);
              if (error) setError(null);
            }}
            placeholder="e.g. John Dow"
            placeholderTextColor="#9CA3AF"
          />

          <Text style={styles.inputLabel}>Amount (USD)</Text>
          <TextInput
            style={styles.input}
            value={amountInput}
            onChangeText={(text) => {
              setAmountInput(text);
              if (error) setError(null);
            }}
            placeholder="e.g. 456.98"
            placeholderTextColor="#9CA3AF"
            keyboardType="decimal-pad"
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <View style={styles.footerButtons}>
            <Pressable style={styles.cancelBtn} onPress={handleClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.submitBtn, { backgroundColor: meta.color }]}
              onPress={handleSubmit}
            >
              <Text style={styles.submitText}>{meta.buttonLabel}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 18,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 16,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  titleWrap: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  subtitle: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 2,
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#374151",
    marginBottom: 6,
  },
  input: {
    backgroundColor: "#F3F4F6",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
    color: "#111827",
    marginBottom: 12,
  },
  errorText: {
    color: "#DC2626",
    fontSize: 12.5,
    fontWeight: "500",
    marginBottom: 10,
  },
  footerButtons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: "#F3F4F6",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#374151",
  },
  submitBtn: {
    flex: 1.4,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  submitText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});

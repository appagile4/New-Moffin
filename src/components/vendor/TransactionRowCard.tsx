import { Feather, Ionicons } from "@expo/vector-icons";
import React, { memo, useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useAppSelector } from "@/store/hooks";
import {
  formatAmountForCurrency,
  type TransactionStatus,
  type TransactionType,
  type VendorTransaction,
} from "@/store/slices/vendorWalletSlice";

interface TransactionRowCardProps {
  transaction: VendorTransaction;
  showApprovalActions?: boolean;
  isBusy?: boolean;
  onApprove?: (txn: VendorTransaction) => void;
  onReject?: (txn: VendorTransaction) => void;
}

const STATUS_BAR_COLORS: Record<TransactionStatus, string> = {
  approved: "#16A34A",
  pending: "#FBBF24",
  rejected: "#DC2626",
};

const TYPE_ICON_STYLES: Record<
  TransactionType,
  { bg: string; color: string; iconName: string; iconLib: "ionicons" | "feather" }
> = {
  topup: {
    bg: "#DCFCE7",
    color: "#15803D",
    iconName: "arrow-up",
    iconLib: "feather",
  },
  deposit: {
    bg: "#DBEAFE",
    color: "#1D4ED8",
    iconName: "arrow-down",
    iconLib: "feather",
  },
  withdraw: {
    bg: "#F3E8FF",
    color: "#7E22CE",
    iconName: "arrow-up-right",
    iconLib: "feather",
  },
  transfer: {
    bg: "#FFEDD5",
    color: "#EA580C",
    iconName: "swap-horizontal",
    iconLib: "ionicons",
  },
};

export const TransactionRowCard: React.FC<TransactionRowCardProps> = memo(
  ({
    transaction,
    showApprovalActions = false,
    isBusy = false,
    onApprove,
    onReject,
  }) => {
    const currency = useAppSelector((state) => state.vendorWallet.currency);
    const typeVisual = TYPE_ICON_STYLES[transaction.type];
    const isInflow =
      transaction.type === "topup" || transaction.type === "deposit";
    const isApproved = transaction.status === "approved";
    const showPendingButtons =
      showApprovalActions &&
      transaction.status === "pending" &&
      transaction.canVendorAct;

    const formattedAmount = useMemo(
      () => formatAmountForCurrency(transaction.amountInr, currency),
      [transaction.amountInr, currency]
    );
    const amountPrefix = isInflow
      ? isApproved
        ? "+ "
        : ""
      : isApproved
        ? "- "
        : "";
    const amountToneStyle =
      transaction.status === "pending"
        ? styles.pendingText
        : transaction.status === "rejected"
          ? styles.outflowText
          : isInflow
            ? styles.inflowText
            : styles.outflowText;

    return (
      <View style={styles.card}>
        <View
          style={[
            styles.statusBar,
            { backgroundColor: STATUS_BAR_COLORS[transaction.status] },
          ]}
        />

        <View style={styles.cardBody}>
          <View
            style={[styles.typeCircle, { backgroundColor: typeVisual.bg }]}
          >
            {typeVisual.iconLib === "ionicons" ? (
              <Ionicons
                name={typeVisual.iconName as "swap-horizontal"}
                size={18}
                color={typeVisual.color}
              />
            ) : (
              <Feather
                name={typeVisual.iconName as "arrow-up"}
                size={18}
                color={typeVisual.color}
              />
            )}
          </View>

          <View style={styles.middleMeta}>
            <Text style={styles.partyName} numberOfLines={1}>
              {transaction.partyName}
            </Text>
            <Text style={styles.txnCode} numberOfLines={1}>
              {transaction.txnCode}
              {transaction.subtitle ? ` • ${transaction.subtitle}` : ""}
            </Text>
          </View>

          <View style={styles.rightSection}>
            <View style={styles.amountDateCol}>
              <Text style={[styles.amountText, amountToneStyle]}>
                {`${amountPrefix}${formattedAmount}`}
              </Text>
              <Text style={styles.dateText} numberOfLines={1}>
                {transaction.createdAtLabel}
              </Text>
            </View>

            {showPendingButtons ? (
              <View style={styles.actionButtonsRow}>
                <Pressable
                  style={[styles.actionBtn, styles.approveBtn]}
                  disabled={isBusy}
                  onPress={() => onApprove?.(transaction)}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={`Approve ${transaction.txnCode}`}
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                  )}
                </Pressable>

                <Pressable
                  style={[styles.actionBtn, styles.rejectBtn]}
                  disabled={isBusy}
                  onPress={() => onReject?.(transaction)}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={`Reject ${transaction.txnCode}`}
                >
                  <Ionicons name="close" size={16} color="#FFFFFF" />
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    );
  }
);
TransactionRowCard.displayName = "TransactionRowCard";

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#F1F5F9",
    marginBottom: 10,
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  statusBar: {
    width: 5,
  },
  cardBody: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 10,
  },
  typeCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: "center",
    alignItems: "center",
  },
  middleMeta: {
    flex: 1,
    minWidth: 72,
  },
  partyName: {
    fontSize: 14,
    fontWeight: "600",
    color: "#111827",
  },
  txnCode: {
    fontSize: 11.5,
    fontWeight: "500",
    color: "#9CA3AF",
    marginTop: 2,
  },
  rightSection: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  amountDateCol: {
    alignItems: "flex-end",
  },
  amountText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  inflowText: {
    color: "#16A34A",
  },
  pendingText: {
    color: "#B45309",
  },
  outflowText: {
    color: "#EF4444",
  },
  dateText: {
    fontSize: 10.5,
    color: "#9CA3AF",
    marginTop: 2,
  },
  actionButtonsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  actionBtn: {
    width: 30,
    height: 30,
    borderRadius: 7,
    justifyContent: "center",
    alignItems: "center",
  },
  approveBtn: {
    backgroundColor: "#15803D",
  },
  rejectBtn: {
    backgroundColor: "#E11D48",
  },
});

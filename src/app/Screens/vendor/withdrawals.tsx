import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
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
import { MetricsAndListSkeleton } from "@/components/vendor/VendorSkeletons";
import { VendorSubScreenHeader } from "@/components/vendor/VendorSubScreenHeader";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  approveWithdrawalThunk,
  createWithdrawalThunk,
  fetchWithdrawalsBundleThunk,
  rejectWithdrawalThunk,
} from "@/store/slices/vendorPortalSlice";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import { getBottomSafePadding } from "@/utils/layout";
import { confirmPlatformAction, showPlatformAlert } from "@/utils/platformAlert";
import { formatDateTimeLabel } from "@/utils/walletMetrics";

const WITHDRAWAL_STATUS_CHIPS = [
  { key: "all", label: "All" },
  { key: "PENDING_ADMIN_PAYMENT", label: "Pending Admin" },
  { key: "PAYMENT_SENT_BY_ADMIN", label: "Sent by Admin" },
  { key: "APPROVED", label: "Approved" },
  { key: "REJECTED", label: "Rejected" },
];

export default function VendorWithdrawalsScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const vendorProfile = useAppSelector((state) => state.vendorAuth.vendor);
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const {
    withdrawals,
    withdrawalEligibility,
    withdrawalsPagination,
    isLoadingWithdrawals,
    isLoadingMoreWithdrawals,
    wallet,
    bankAccounts,
    wallets,
    isSaving,
    actionPendingId,
  } = useAppSelector((state) => state.vendorPortal);

  const [refreshing, setRefreshing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");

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
      void dispatch(fetchWithdrawalsBundleThunk({ status: statusFilter }));
    }
  }, [dispatch, token, statusFilter]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await dispatch(fetchWithdrawalsBundleThunk({ status: statusFilter }));
    setRefreshing(false);
  }, [dispatch, statusFilter]);

  const pendingReservedAmount =
    withdrawalEligibility?.pendingReservedAmount ??
    withdrawals
      .filter(
        (w) =>
          w.status === "PENDING_ADMIN_PAYMENT" ||
          w.status === "PAYMENT_SENT_BY_ADMIN"
      )
      .reduce((sum, w) => sum + (Number(w.amount) || 0), 0);
  const availableWithdrawable =
    withdrawalEligibility?.availableWalletBalance ??
    Math.max(0, (wallet?.commissionBalance ?? 0) - pendingReservedAmount);

  const silverVCount =
    withdrawalEligibility?.silverVAchievementCount ??
    vendorProfile?.silverVAchievementCount ??
    0;
  const requiredSilverVCount =
    withdrawalEligibility?.requiredAchievements ??
    vendorProfile?.requiredSilverVAchievements ??
    2;
  const isWithdrawalUnlocked =
    withdrawalEligibility?.isWithdrawalEligible ??
    Boolean(vendorProfile?.isWithdrawalEligible) ??
    silverVCount >= requiredSilverVCount;
  const minWithdrawalAmount = withdrawalEligibility?.minWithdrawalAmount ?? 25000;

  const isVendorKycApproved =
    withdrawalEligibility?.isVendorVerified ??
    vendorProfile?.verificationStatus === "approved";
  const isAccountActive =
    withdrawalEligibility?.isAccountActive ??
    Boolean(vendorProfile?.isActive ?? true);
  const verifiedBanks =
    withdrawalEligibility?.verifiedBankAccounts ?? bankAccounts;
  const primaryBank =
    withdrawalEligibility?.defaultBankAccount ??
    verifiedBanks.find((b) => b.isDefault) ??
    verifiedBanks[0] ??
    null;
  const hasVerifiedBank =
    withdrawalEligibility?.hasVerifiedBankAccount ??
    (isVendorKycApproved && verifiedBanks.length > 0);

  const eligibleWithdrawalAmount =
    withdrawalEligibility?.eligibleWithdrawalAmount ??
    (isWithdrawalUnlocked &&
    isAccountActive &&
    hasVerifiedBank &&
    availableWithdrawable >= minWithdrawalAmount
      ? availableWithdrawable
      : 0);

  const canSubmitWithdrawal =
    withdrawalEligibility?.canSubmitWithdrawal ??
    (isWithdrawalUnlocked &&
      isAccountActive &&
      hasVerifiedBank &&
      availableWithdrawable >= minWithdrawalAmount);

  const minWithdrawalLabel = formatAmountForCurrency(
    minWithdrawalAmount,
    currency,
    { maximumFractionDigits: 0 }
  );

  const eligibilityMessage = !isAccountActive
    ? "Your vendor account must be active and authorized to request withdrawals."
    : !isWithdrawalUnlocked
      ? silverVCount === 1
        ? "Complete one more Silver V Tier achievement to unlock withdrawals."
        : `Achieve Silver V Tier at least 2 times in your lifetime to unlock withdrawals (minimum ${minWithdrawalLabel}).`
      : availableWithdrawable < minWithdrawalAmount
        ? `Your withdrawal eligibility is unlocked. Minimum withdrawal amount is ${minWithdrawalLabel}, subject to available wallet balance.`
        : !hasVerifiedBank
          ? "Your withdrawal eligibility is unlocked. Verify your KYC and add valid bank account details before submitting a request."
          : `Your withdrawal eligibility is unlocked. Minimum withdrawal amount is ${minWithdrawalLabel}, subject to available wallet balance.`;

  const openModal = useCallback(() => {
    if (!isWithdrawalUnlocked) {
      showPlatformAlert(
        "Withdrawal Eligibility Locked",
        silverVCount === 1
          ? "Complete one more Silver V Tier achievement to unlock withdrawals."
          : "You need 2 lifetime Silver V Tier achievements to unlock withdrawals."
      );
      return;
    }
    if (!isVendorKycApproved || verifiedBanks.length === 0) {
      showPlatformAlert(
        "Verified Bank Details Required",
        "Complete vendor KYC verification and add an active settlement bank account before requesting a withdrawal."
      );
      return;
    }
    if (availableWithdrawable < minWithdrawalAmount) {
      showPlatformAlert(
        "Minimum Balance Required",
        `Your withdrawal eligibility is unlocked. Minimum withdrawal amount is ${minWithdrawalLabel}, subject to available wallet balance.`
      );
      return;
    }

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
  }, [
    availableWithdrawable,
    bankAccounts,
    isVendorKycApproved,
    isWithdrawalUnlocked,
    minWithdrawalAmount,
    minWithdrawalLabel,
    silverVCount,
    verifiedBanks.length,
    wallets,
  ]);

  const handleCreate = async () => {
    if (!isWithdrawalUnlocked) {
      setFormError(
        silverVCount === 1
          ? "Complete one more Silver V Tier achievement to unlock withdrawals."
          : "Achieve Silver V Tier at least 2 times in your lifetime to unlock withdrawals."
      );
      return;
    }

    const amount = Number.parseFloat(amountInput.replace(/,/g, "").trim());
    if (!Number.isFinite(amount) || amount < minWithdrawalAmount) {
      setFormError(
        `Minimum withdrawal amount is ₹${minWithdrawalAmount.toLocaleString("en-IN")} (${minWithdrawalLabel}).`
      );
      return;
    }
    if (amount > availableWithdrawable) {
      setFormError(
        `Insufficient available wallet balance. Available: ${formatAmountForCurrency(availableWithdrawable, currency)} (₹${availableWithdrawable.toLocaleString("en-IN")})`
      );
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

  const handleApprove = useCallback(
    (withdrawalId: string) => {
      confirmPlatformAction({
        title: "Confirm Payout Receipt",
        message: `Confirm you received the payout for ${withdrawalId}?`,
        confirmLabel: "Confirm Received",
        onConfirm: async () => {
          try {
            await dispatch(approveWithdrawalThunk(withdrawalId)).unwrap();
            showPlatformAlert(
              "Withdrawal Confirmed",
              "Commission deduction settled cleanly."
            );
          } catch (err) {
            showPlatformAlert(
              "Failed",
              typeof err === "string" ? err : "Could not approve withdrawal."
            );
          }
        },
      });
    },
    [dispatch]
  );

  const handleReject = useCallback(
    (withdrawalId: string) => {
      confirmPlatformAction({
        title: "Reject Payout",
        message: `Mark withdrawal ${withdrawalId} as not received/rejected?`,
        confirmLabel: "Reject",
        destructive: true,
        onConfirm: async () => {
          try {
            await dispatch(rejectWithdrawalThunk({ withdrawalId })).unwrap();
            showPlatformAlert(
              "Marked Rejected",
              "Withdrawal rejected. No commission was deducted."
            );
          } catch (err) {
            showPlatformAlert(
              "Failed",
              typeof err === "string" ? err : "Could not reject withdrawal."
            );
          }
        },
      });
    },
    [dispatch]
  );

  const savedChoices = destType === "bank" ? bankAccounts : wallets;

  const displayedSilverCount = Math.min(requiredSilverVCount, silverVCount);

  const handleLoadMoreWithdrawals = useCallback(() => {
    if (
      isLoadingWithdrawals ||
      isLoadingMoreWithdrawals ||
      withdrawalsPagination.page >= withdrawalsPagination.totalPages
    ) {
      return;
    }
    void dispatch(
      fetchWithdrawalsBundleThunk({
        status: statusFilter,
        page: withdrawalsPagination.page + 1,
        limit: withdrawalsPagination.limit || 20,
        append: true,
      })
    );
  }, [
    dispatch,
    isLoadingMoreWithdrawals,
    isLoadingWithdrawals,
    statusFilter,
    withdrawalsPagination.limit,
    withdrawalsPagination.page,
    withdrawalsPagination.totalPages,
  ]);

  const withdrawalKeyExtractor = useCallback(
    (item: (typeof withdrawals)[number]) => item.id,
    []
  );

  const contentContainerStyle = useMemo(
    () => [styles.scrollContent, { paddingBottom: getBottomSafePadding(insets) }],
    [insets]
  );

  const renderWithdrawalItem = useCallback(
    ({ item }: { item: (typeof withdrawals)[number] }) => {
      const badge =
        item.status === "APPROVED"
          ? { bg: "#DCFCE7", text: "#15803D" }
          : item.status === "REJECTED"
            ? { bg: "#FEE2E2", text: "#DC2626" }
            : { bg: "#FEF3C7", text: "#B45309" };

      const busy =
        actionPendingId === item.withdrawalId || actionPendingId === item.id;

      return (
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <View>
              <Text style={styles.wthCode}>{item.withdrawalId}</Text>
              <Text style={styles.amountText}>
                {formatAmountForCurrency(item.amount, currency)}
              </Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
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
    },
    [actionPendingId, currency, handleApprove, handleReject]
  );

  const listHeader = useMemo(
    () => (
      <>
        <VendorSubScreenHeader
          title="Commission Withdrawals"
          subtitle={`Min payout ${minWithdrawalLabel} • 2 lifetime Silver V tiers required`}
          rightSlot={
            <Pressable
              style={[
                styles.addBtn,
                !canSubmitWithdrawal ? styles.addBtnDisabled : null,
              ]}
              onPress={openModal}
            >
              <Ionicons
                name={canSubmitWithdrawal ? "add" : "lock-closed-outline"}
                size={16}
                color="#FFFFFF"
              />
              <Text style={styles.addBtnText}>
                {canSubmitWithdrawal ? "Request" : "Locked"}
              </Text>
            </Pressable>
          }
        />

        <View style={styles.summaryCard}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Available Balance</Text>
            <Text style={styles.summaryVal}>
              {formatAmountForCurrency(availableWithdrawable, currency)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Total Withdrawn</Text>
            <Text style={styles.summaryVal}>
              {formatAmountForCurrency(wallet?.totalWithdrawn ?? 0, currency)}
            </Text>
          </View>
        </View>

        {/* Dedicated Withdrawal Eligibility Card */}
        <View style={styles.eligibilityCard}>
          <View style={styles.eligibilityHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eligibilityTitle}>Withdrawal Eligibility</Text>
              <Text style={styles.eligibilitySub}>
                Lifetime Silver V Tier qualification (permanent, no monthly reset)
              </Text>
            </View>
            <View
              style={[
                styles.eligibilityPill,
                isWithdrawalUnlocked
                  ? styles.eligibilityPillUnlocked
                  : silverVCount === 1
                    ? styles.eligibilityPillProgress
                    : styles.eligibilityPillLocked,
              ]}
            >
              <Text
                style={[
                  styles.eligibilityPillText,
                  isWithdrawalUnlocked
                    ? styles.eligibilityPillTextUnlocked
                    : silverVCount === 1
                      ? styles.eligibilityPillTextProgress
                      : styles.eligibilityPillTextLocked,
                ]}
              >
                {isWithdrawalUnlocked
                  ? "ELIGIBLE"
                  : silverVCount === 1
                    ? "1/2 IN PROGRESS"
                    : "LOCKED"}
              </Text>
            </View>
          </View>

          <View style={styles.milestoneRow}>
            {[0, 1].map((idx) => {
              const reached = silverVCount >= idx + 1;
              return (
                <View
                  key={idx}
                  style={[
                    styles.milestoneSegment,
                    reached ? styles.milestoneSegmentDone : null,
                  ]}
                />
              );
            })}
            <Text style={styles.milestoneCountText}>
              Silver V Achievements: {displayedSilverCount}/{requiredSilverVCount}
              {silverVCount > requiredSilverVCount
                ? ` (${silverVCount} lifetime)`
                : ""}
            </Text>
          </View>

          <View style={styles.eligibilityGrid}>
            <View style={styles.eligibilityStatBox}>
              <Text style={styles.eligibilityStatLabel}>Silver V Count</Text>
              <Text style={styles.eligibilityStatVal}>
                {displayedSilverCount}/{requiredSilverVCount}
              </Text>
            </View>
            <View style={styles.eligibilityStatBox}>
              <Text style={styles.eligibilityStatLabel}>Min Withdrawal</Text>
              <Text style={styles.eligibilityStatVal}>
                {minWithdrawalLabel}
              </Text>
            </View>
            <View style={styles.eligibilityStatBox}>
              <Text style={styles.eligibilityStatLabel}>Available Balance</Text>
              <Text style={styles.eligibilityStatVal}>
                {formatAmountForCurrency(availableWithdrawable, currency)}
              </Text>
            </View>
            <View style={styles.eligibilityStatBox}>
              <Text style={styles.eligibilityStatLabel}>Eligible Amount</Text>
              <Text
                style={[
                  styles.eligibilityStatVal,
                  eligibleWithdrawalAmount > 0
                    ? { color: "#15803D" }
                    : { color: "#6B7280" },
                ]}
              >
                {formatAmountForCurrency(eligibleWithdrawalAmount, currency)}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.eligibilityNoticeBox,
              isWithdrawalUnlocked
                ? availableWithdrawable >= minWithdrawalAmount && hasVerifiedBank
                  ? styles.noticeBoxSuccess
                  : styles.noticeBoxInfo
                : styles.noticeBoxWarning,
            ]}
          >
            <Ionicons
              name={
                isWithdrawalUnlocked
                  ? "checkmark-circle-outline"
                  : "information-circle-outline"
              }
              size={18}
              color={isWithdrawalUnlocked ? "#15803D" : "#B45309"}
            />
            <Text
              style={[
                styles.eligibilityNoticeText,
                isWithdrawalUnlocked ? { color: "#166534" } : { color: "#92400E" },
              ]}
            >
              {eligibilityMessage}
            </Text>
          </View>

          <View style={styles.bankSummaryRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.bankSummaryLabel}>
                Verified Settlement Bank Account
              </Text>
              {primaryBank ? (
                <Text style={styles.bankSummaryVal}>
                  {primaryBank.bankName} •{" "}
                  {primaryBank.accountNumber.length > 4
                    ? `****${primaryBank.accountNumber.slice(-4)}`
                    : primaryBank.accountNumber}{" "}
                  • IFSC {primaryBank.ifscCode}
                  {!isVendorKycApproved ? " (KYC Pending)" : ""}
                </Text>
              ) : (
                <Text style={styles.bankSummaryMissing}>
                  No active verified bank account linked yet.
                </Text>
              )}
            </View>
            <Pressable
              style={styles.bankManageBtn}
              onPress={() => router.push("/Screens/vendor/bank-accounts")}
            >
              <Text style={styles.bankManageBtnText}>Manage</Text>
            </Pressable>
          </View>

          {withdrawalEligibility?.achievements &&
          withdrawalEligibility.achievements.length > 0 ? (
            <View style={styles.achievementHistoryWrap}>
              <Text style={styles.achievementHistoryLabel}>
                Verified Silver V Achievement History
              </Text>
              <View style={styles.achievementPills}>
                {withdrawalEligibility.achievements.map((ach) => (
                  <View key={ach.id} style={styles.achievementPill}>
                    <Ionicons name="trophy" size={12} color="#B45309" />
                    <Text style={styles.achievementPillText}>
                      {ach.monthLabel || `${ach.month}/${ach.year}`} •{" "}
                      {formatAmountForCurrency(ach.totalMonthlyTopUp, currency, {
                        maximumFractionDigits: 0,
                      })}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <Pressable
            style={[
              styles.primaryRequestCta,
              !canSubmitWithdrawal ? styles.primaryRequestCtaDisabled : null,
            ]}
            onPress={openModal}
          >
            <Ionicons
              name={
                canSubmitWithdrawal ? "cash-outline" : "lock-closed-outline"
              }
              size={17}
              color={canSubmitWithdrawal ? "#FFFFFF" : "#6B7280"}
            />
            <Text
              style={[
                styles.primaryRequestCtaText,
                !canSubmitWithdrawal
                  ? styles.primaryRequestCtaTextDisabled
                  : null,
              ]}
            >
              {canSubmitWithdrawal
                ? "Submit Withdrawal Request"
                : !isWithdrawalUnlocked
                  ? `Withdrawals Locked (${displayedSilverCount}/2 Silver V)`
                  : !hasVerifiedBank
                    ? "Verify KYC & Bank Account First"
                    : `Min ${minWithdrawalLabel} Available Balance Required`}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterChipsRow}
        >
          {WITHDRAWAL_STATUS_CHIPS.map((chip) => {
            const active = statusFilter === chip.key;
            return (
              <Pressable
                key={chip.key}
                style={[styles.filterChip, active ? styles.filterChipActive : null]}
                onPress={() => setStatusFilter(chip.key)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active ? styles.filterChipTextActive : null,
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </>
    ),
    [
      availableWithdrawable,
      canSubmitWithdrawal,
      currency,
      displayedSilverCount,
      eligibilityMessage,
      eligibleWithdrawalAmount,
      hasVerifiedBank,
      isVendorKycApproved,
      isWithdrawalUnlocked,
      minWithdrawalAmount,
      minWithdrawalLabel,
      openModal,
      primaryBank,
      requiredSilverVCount,
      silverVCount,
      statusFilter,
      wallet?.totalWithdrawn,
      withdrawalEligibility,
    ]
  );

  const listEmpty = useMemo(
    () =>
      isLoadingWithdrawals ? (
        <MetricsAndListSkeleton count={4} />
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            No commission withdrawal requests match this filter.
          </Text>
        </View>
      ),
    [isLoadingWithdrawals]
  );

  const listFooter = useMemo(() => {
    if (withdrawalsPagination.page >= withdrawalsPagination.totalPages) {
      return undefined;
    }
    return (
      <Pressable
        style={styles.loadMoreBtn}
        disabled={isLoadingMoreWithdrawals}
        onPress={handleLoadMoreWithdrawals}
      >
        {isLoadingMoreWithdrawals ? (
          <ActivityIndicator size="small" color="#2621F3" />
        ) : (
          <Text style={styles.loadMoreBtnText}>
            Load More Withdrawals ({withdrawals.length} /{" "}
            {withdrawalsPagination.total})
          </Text>
        )}
      </Pressable>
    );
  }, [
    handleLoadMoreWithdrawals,
    isLoadingMoreWithdrawals,
    withdrawals.length,
    withdrawalsPagination.page,
    withdrawalsPagination.total,
    withdrawalsPagination.totalPages,
  ]);

  const savedChoiceKeyExtractor = useCallback(
    (entry: (typeof savedChoices)[number]) => entry.id,
    []
  );

  const renderSavedChoiceItem = useCallback(
    ({ item: entry }: { item: (typeof savedChoices)[number] }) => {
      const active = selectedId === entry.id;
      const label =
        "bankName" in entry
          ? `${entry.bankName} • ${entry.accountNumber}`
          : `${entry.walletName} • ${entry.walletId}`;
      return (
        <Pressable
          style={[styles.savedRow, active ? styles.savedRowActive : null]}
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
    },
    [selectedId]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <FlatList
        data={withdrawals}
        keyExtractor={withdrawalKeyExtractor}
        renderItem={renderWithdrawalItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={listFooter}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
        onEndReached={handleLoadMoreWithdrawals}
        onEndReachedThreshold={0.35}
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
            <FlatList
              data={!isManual ? savedChoices : []}
              keyExtractor={savedChoiceKeyExtractor}
              renderItem={renderSavedChoiceItem}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={10}
              maxToRenderPerBatch={10}
              windowSize={5}
              removeClippedSubviews={false}
              contentContainerStyle={{
                paddingBottom: getBottomSafePadding(insets, 36),
              }}
              ListHeaderComponent={
                <View>
                  <View style={styles.modalHeader}>
                    <Text style={styles.modalTitle}>
                      Request Commission Payout
                    </Text>
                    <Pressable onPress={() => setModalOpen(false)}>
                      <Ionicons name="close" size={22} color="#6B7280" />
                    </Pressable>
                  </View>

                  <TextInput
                    style={styles.input}
                    placeholder={`Amount in INR (Min ₹${minWithdrawalAmount.toLocaleString("en-IN")})`}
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
                </View>
              }
              ListEmptyComponent={
                !isManual ? (
                  <Text style={styles.emptySavedText}>
                    No saved {destType} found. Toggle manual entry above.
                  </Text>
                ) : undefined
              }
              ListFooterComponent={
                <View style={{ marginTop: !isManual ? 10 : 0 }}>
                  {isManual ? (
                    destType === "bank" ? (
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
                    )
                  ) : null}

                  <TextInput
                    style={styles.input}
                    placeholder="Notes (optional)"
                    placeholderTextColor="#9CA3AF"
                    value={notes}
                    onChangeText={setNotes}
                  />

                  {formError ? (
                    <Text style={styles.errorText}>{formError}</Text>
                  ) : null}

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
              }
            />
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
  addBtnDisabled: { backgroundColor: "#9CA3AF" },
  addBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  eligibilityCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 14,
    marginBottom: 14,
  },
  eligibilityHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  eligibilityTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  eligibilitySub: { fontSize: 11.5, color: "#6B7280", marginTop: 2 },
  eligibilityPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  eligibilityPillUnlocked: { backgroundColor: "#DCFCE7" },
  eligibilityPillProgress: { backgroundColor: "#FEF3C7" },
  eligibilityPillLocked: { backgroundColor: "#FEE2E2" },
  eligibilityPillText: { fontSize: 10, fontWeight: "800" },
  eligibilityPillTextUnlocked: { color: "#15803D" },
  eligibilityPillTextProgress: { color: "#B45309" },
  eligibilityPillTextLocked: { color: "#DC2626" },
  milestoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    marginBottom: 12,
  },
  milestoneSegment: {
    width: 34,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#E5E7EB",
  },
  milestoneSegmentDone: { backgroundColor: "#2621F3" },
  milestoneCountText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: "#1F2937",
    marginLeft: 4,
  },
  eligibilityGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  eligibilityStatBox: {
    width: "48.5%",
    backgroundColor: "#F9FAFB",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 10,
  },
  eligibilityStatLabel: { fontSize: 11, color: "#6B7280", fontWeight: "600" },
  eligibilityStatVal: {
    fontSize: 14,
    fontWeight: "800",
    color: "#111827",
    marginTop: 3,
  },
  eligibilityNoticeBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  noticeBoxSuccess: { backgroundColor: "#ECFDF5" },
  noticeBoxInfo: { backgroundColor: "#F0FDF4" },
  noticeBoxWarning: { backgroundColor: "#FFFBEB" },
  eligibilityNoticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
  },
  bankSummaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F9FAFB",
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    marginBottom: 10,
  },
  bankSummaryLabel: { fontSize: 11, fontWeight: "700", color: "#4B5563" },
  bankSummaryVal: { fontSize: 12, color: "#111827", marginTop: 2 },
  bankSummaryMissing: { fontSize: 12, color: "#DC2626", marginTop: 2 },
  bankManageBtn: {
    backgroundColor: "#EEF2FF",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  bankManageBtnText: { fontSize: 11.5, fontWeight: "700", color: "#2621F3" },
  achievementHistoryWrap: { marginBottom: 10 },
  achievementHistoryLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#4B5563",
    marginBottom: 6,
  },
  achievementPills: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  achievementPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  achievementPillText: { fontSize: 11, fontWeight: "700", color: "#92400E" },
  primaryRequestCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: "#2621F3",
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  primaryRequestCtaDisabled: {
    backgroundColor: "#E5E7EB",
  },
  primaryRequestCtaText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  primaryRequestCtaTextDisabled: {
    color: "#4B5563",
  },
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
  filterChipsRow: { gap: 8, marginBottom: 12 },
  filterChip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  filterChipActive: { backgroundColor: "#2621F3", borderColor: "#2621F3" },
  filterChipText: { fontSize: 12, fontWeight: "600", color: "#4B5563" },
  filterChipTextActive: { color: "#FFFFFF" },
  loadMoreBtn: {
    marginTop: 6,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#C7D2FE",
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreBtnText: { fontSize: 13, fontWeight: "700", color: "#2621F3" },
});

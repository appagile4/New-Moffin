import { VendorSubScreenHeader } from "@/components/vendor/VendorSubScreenHeader";
import { resolveVendorCountry } from "@/constants/currencies";
import { setTopUpsIncludeAllCountriesPref } from "@/services/socketClient";
import type { ProfilePhotoAsset } from "@/services/vendorAuthApi";
import {
  checkTransactionIdApi,
  type CompanyPaymentDestination,
  type PaymentConfirmationItem,
  type TopUpRequestItem,
} from "@/services/vendorPortalApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  createTopUpThunk,
  fetchDashboardBundleThunk,
  fetchPaymentDestinationsThunk,
  fetchTopUpsBundleThunk,
  submitPaymentConfirmationThunk,
} from "@/store/slices/vendorPortalSlice";
import { formatAmountForCurrency } from "@/store/slices/vendorWalletSlice";
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";
import { getBottomSafePadding } from "@/utils/layout";
import { formatDateTimeLabel } from "@/utils/walletMetrics";
import { CardListSkeleton } from "@/components/vendor/VendorSkeletons";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

const TOPUP_STATUS_CHIPS = [
  { key: "all", label: "All" },
  { key: "PENDING_ADMIN_RESPONSE", label: "Pending Admin" },
  { key: "AWAITING_PAYMENT", label: "Awaiting Pay" },
  { key: "PAYMENT_SUBMITTED", label: "Submitted" },
  { key: "COMPLETED", label: "Completed" },
  { key: "REJECTED", label: "Rejected" },
];

const isNewArchitecture =
  Boolean((globalThis as { RN$Bridgeless?: boolean }).RN$Bridgeless) ||
  Boolean(
    (globalThis as { nativeFabricUIManager?: unknown }).nativeFabricUIManager
  );

if (
  Platform.OS === "android" &&
  !isNewArchitecture &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const METHOD_OPTIONS: { key: "bank" | "wallet" | "both"; label: string }[] = [
  { key: "bank", label: "Bank" },
  { key: "wallet", label: "Wallet / UPI" },
  { key: "both", label: "Both" },
];

interface ResolvedAssignedDestination {
  destinationId: string;
  name: string;
  type: "bank" | "wallet";
  assignedAmount: number | null;
  destination?: Partial<CompanyPaymentDestination>;
  instructions: string | null;
}

interface LegProofDraft {
  amount: string;
  utr: string;
  utrStatus: {
    checked: boolean;
    isUnique: boolean;
    message: string;
  } | null;
  note: string;
  asset: ProfilePhotoAsset | null;
}

const mergeDestinationFields = (
  ...sources: (Partial<CompanyPaymentDestination> | undefined)[]
): Partial<CompanyPaymentDestination> | undefined => {
  const merged: Record<string, unknown> = {};
  let hasAny = false;
  for (const src of sources) {
    if (!src) continue;
    hasAny = true;
    for (const [k, v] of Object.entries(src)) {
      if (v !== undefined && v !== null && v !== "") {
        merged[k] = v;
      } else if (!(k in merged)) {
        merged[k] = v;
      }
    }
  }
  return hasAny ? (merged as Partial<CompanyPaymentDestination>) : undefined;
};

const getTopUpAssignedOptions = (
  item: TopUpRequestItem,
  catalog: CompanyPaymentDestination[],
): ResolvedAssignedDestination[] => {
  const catalogMap = new Map(catalog.map((d) => [d.id, d]));
  const allocs = item.adminResponse?.destinationAllocations ?? [];
  const assignedMap = new Map(
    (item.adminResponse?.assignedDestinations ?? []).map((d) => [d.id, d]),
  );

  if (allocs.length > 0) {
    return allocs.map((a) => {
      const mergedDest = mergeDestinationFields(
        a.destination,
        assignedMap.get(a.destinationId),
        catalogMap.get(a.destinationId),
      );

      return {
        destinationId: a.destinationId,
        name:
          mergedDest?.name ||
          a.destinationName ||
          a.name ||
          a.destinationId,
        type: (a.type ?? mergedDest?.type ?? "bank") as "bank" | "wallet",
        assignedAmount: a.assignedAmount ?? a.amount ?? null,
        destination: mergedDest,
        instructions: mergedDest?.instructions ?? a.instructions ?? null,
      };
    });
  }

  const assignedList = item.adminResponse?.assignedDestinations ?? [];
  if (assignedList.length > 0) {
    return assignedList.map((d) => {
      const mergedDest = mergeDestinationFields(d, catalogMap.get(d.id)) ?? d;
      return {
        destinationId: d.id,
        name: mergedDest.name || d.name,
        type: (mergedDest.type || d.type) as "bank" | "wallet",
        assignedAmount:
          assignedList.length === 1
            ? (item.adminResponse?.approvedAmount ?? item.requestedAmount)
            : null,
        destination: mergedDest,
        instructions: mergedDest.instructions ?? null,
      };
    });
  }

  const selectedIds = item.adminResponse?.selectedDestinations ?? [];
  return selectedIds
    .map((id) => catalogMap.get(id))
    .filter((d): d is CompanyPaymentDestination => Boolean(d))
    .map((d) => ({
      destinationId: d.id,
      name: d.name,
      type: d.type,
      assignedAmount:
        selectedIds.length === 1
          ? (item.adminResponse?.approvedAmount ?? item.requestedAmount)
          : null,
      destination: d,
      instructions: d.instructions ?? null,
    }));
};

const buildDestinationDetailRows = (
  dest: Partial<CompanyPaymentDestination> | undefined,
  type: "bank" | "wallet",
  fallbackName: string,
  instructions: string | null,
): { rows: { label: string; value: string }[]; qrCode: string | null } => {
  const rows: { label: string; value: string }[] = [];
  const kind = dest?.type || type;
  const qrCode = dest?.qrCode ?? null;

  if (kind === "bank") {
    const bankLabel = dest?.bankName || fallbackName;
    if (bankLabel) rows.push({ label: "Bank", value: bankLabel });
    if (dest?.accountHolderName) {
      rows.push({ label: "A/C Holder", value: dest.accountHolderName });
    }
    if (dest?.accountNumber) {
      rows.push({ label: "Account No", value: dest.accountNumber });
    }
    if (dest?.ifscCode) {
      rows.push({ label: "IFSC", value: dest.ifscCode });
    }
    if (dest?.branchName) {
      rows.push({ label: "Branch", value: dest.branchName });
    }
    if (!dest?.accountNumber && !dest?.ifscCode && !dest?.accountHolderName) {
      rows.push({
        label: "Credentials",
        value: "Pending admin setup",
      });
    }
  } else {
    const walletLabel = dest?.walletName || fallbackName;
    if (walletLabel) rows.push({ label: "Wallet", value: walletLabel });
    if (dest?.walletId) {
      rows.push({ label: "UPI / ID", value: dest.walletId });
    }
    if (!dest?.walletId && !qrCode) {
      rows.push({
        label: "Credentials",
        value: "Pending admin setup",
      });
    }
  }

  if (instructions) {
    rows.push({ label: "Note", value: instructions });
  }

  return { rows, qrCode };
};

const findConfirmationForDestination = (
  item: TopUpRequestItem,
  destinationId: string,
): PaymentConfirmationItem | undefined => {
  const list = (item.confirmations ?? []).filter(
    (c) => c.paymentDestinationId === destinationId,
  );
  return (
    list.find((c) => c.status === "APPROVED") ??
    list.find((c) => c.status === "PAYMENT_SUBMITTED") ??
    list[0]
  );
};

const isLegAlreadyCovered = (
  confirmation: PaymentConfirmationItem | undefined,
  locallySubmittedIds: string[],
  destinationId: string,
) =>
  locallySubmittedIds.includes(destinationId) ||
  confirmation?.status === "PAYMENT_SUBMITTED" ||
  confirmation?.status === "APPROVED";

const getStatusAppearance = (status: string) => {
  if (status === "COMPLETED" || status === "APPROVED") {
    return {
      label: "Approved",
      stripe: "#16A34A",
      bg: "#ECFDF5",
      text: "#15803D",
    };
  }
  if (status === "REJECTED" || status === "CANCELLED") {
    return {
      label: status === "CANCELLED" ? "Cancelled" : "Rejected",
      stripe: "#DC2626",
      bg: "#FEF2F2",
      text: "#B91C1C",
    };
  }
  if (status === "AWAITING_PAYMENT") {
    return {
      label: "Pay Now",
      stripe: "#2621F3",
      bg: "#EEF2FF",
      text: "#2621F3",
    };
  }
  if (status === "PAYMENT_SUBMITTED") {
    return {
      label: "In Review",
      stripe: "#D97706",
      bg: "#FFFBEB",
      text: "#B45309",
    };
  }
  return {
    label: "Requested",
    stripe: "#94A3B8",
    bg: "#F1F5F9",
    text: "#475569",
  };
};

export default function VendorTopUpsScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const vendor = useAppSelector((state) => state.vendorAuth.vendor);
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const vendorCountry = resolveVendorCountry(vendor);
  const myCountryLabel =
    vendorCountry?.name || vendor?.countryName || vendor?.countryIso || "My Country";
  const myCountryFlag = vendorCountry?.flag ?? "📍";
  const {
    destinations,
    destinationsPagination,
    isLoadingDestinations,
    isLoadingMoreDestinations,
    topUps,
    topUpsPagination,
    isLoadingTopUps,
    isLoadingMoreTopUps,
    isSaving,
  } = useAppSelector((state) => state.vendorPortal);

  const [refreshing, setRefreshing] = useState(false);
  const [includeAllCountries, setIncludeAllCountries] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [destSearch, setDestSearch] = useState("");
  const [debouncedDestSearch, setDebouncedDestSearch] = useState("");
  const [clientVisibleCount, setClientVisibleCount] = useState(15);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const destSearchTouchedRef = useRef(false);

  // Create Request Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [amountInput, setAmountInput] = useState("");
  const [method, setMethod] = useState<"bank" | "wallet" | "both">("bank");
  const [selectedDestIds, setSelectedDestIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  // Submit Proof Modal
  const [proofTarget, setProofTarget] = useState<TopUpRequestItem | null>(null);
  const [proofDestId, setProofDestId] = useState("");
  const [proofMethod, setProofMethod] = useState<"bank" | "wallet">("bank");
  const [proofAmount, setProofAmount] = useState("");
  const [utrInput, setUtrInput] = useState("");
  const [utrStatus, setUtrStatus] = useState<{
    checked: boolean;
    isUnique: boolean;
    message: string;
  } | null>(null);
  const [proofNote, setProofNote] = useState("");
  const [proofAsset, setProofAsset] = useState<ProfilePhotoAsset | null>(null);
  const [legDrafts, setLegDrafts] = useState<Record<string, LegProofDraft>>({});
  const [submittedLegIds, setSubmittedLegIds] = useState<string[]>([]);
  const [submittingLegKey, setSubmittingLegKey] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  useEffect(() => {
    setTopUpsIncludeAllCountriesPref(includeAllCountries);
    return () => {
      setTopUpsIncludeAllCountriesPref(false);
    };
  }, [includeAllCountries]);

  useEffect(() => {
    if (!token || createOpen) return;
    void dispatch(
      fetchTopUpsBundleThunk({
        includeAllCountries,
        status: statusFilter,
      }),
    );
  }, [dispatch, token, includeAllCountries, statusFilter, createOpen]);

  useEffect(() => {
    if (!createOpen) return;
    const timer = setTimeout(() => {
      setDebouncedDestSearch(destSearch.trim());
      setClientVisibleCount(15);
    }, 280);
    return () => clearTimeout(timer);
  }, [createOpen, destSearch]);

  useEffect(() => {
    if (!token || !createOpen) return;
    destSearchTouchedRef.current = true;
    const promise = dispatch(
      fetchPaymentDestinationsThunk({
        includeAllCountries,
        type: method === "both" ? undefined : method,
        search: debouncedDestSearch || undefined,
        page: 1,
        limit: includeAllCountries ? 15 : 50,
        append: false,
      }),
    );
    return () => {
      promise.abort();
    };
  }, [dispatch, token, createOpen, includeAllCountries, method, debouncedDestSearch]);

  const closeCreateModal = useCallback(() => {
    setCreateOpen(false);
    setDestSearch("");
    setDebouncedDestSearch("");
    setClientVisibleCount(15);
    if (token && destSearchTouchedRef.current) {
      destSearchTouchedRef.current = false;
      void dispatch(
        fetchPaymentDestinationsThunk({
          includeAllCountries,
          page: 1,
          limit: includeAllCountries ? 15 : 50,
          append: false,
        }),
      );
    }
  }, [dispatch, includeAllCountries, token]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await dispatch(
      fetchTopUpsBundleThunk({
        includeAllCountries,
        status: statusFilter,
      }),
    );
    setRefreshing(false);
  }, [dispatch, includeAllCountries, statusFilter]);

  const toggleExpanded = useCallback((id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const toggleDest = useCallback((id: string) => {
    setSelectedDestIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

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
        }),
      ).unwrap();
      closeCreateModal();
      setAmountInput("");
      setSelectedDestIds([]);
      setNotes("");
      void dispatch(fetchDashboardBundleThunk());
    } catch (err) {
      setCreateError(
        typeof err === "string" ? err : "Could not create top-up request.",
      );
    }
  };

  const openProofModal = useCallback(
    (
      topUp: TopUpRequestItem,
      focusDestinationId?: string,
    ) => {
      const assignedOptions = getTopUpAssignedOptions(topUp, destinations);
      const defaultOpt =
        (focusDestinationId
          ? assignedOptions.find((o) => o.destinationId === focusDestinationId)
          : undefined) ??
        assignedOptions.find(
          (o) =>
            !isLegAlreadyCovered(
              findConfirmationForDestination(topUp, o.destinationId),
              [],
              o.destinationId,
            ),
        ) ??
        assignedOptions[0];

      const initialDrafts: Record<string, LegProofDraft> = {};
      for (const opt of assignedOptions) {
        initialDrafts[opt.destinationId] = {
          amount: String(
            opt.assignedAmount ??
              topUp.adminResponse?.approvedAmount ??
              topUp.requestedAmount,
          ),
          utr: "",
          utrStatus: null,
          note: "",
          asset: null,
        };
      }

      setProofTarget(topUp);
      setLegDrafts(initialDrafts);
      setSubmittedLegIds([]);
      setSubmittingLegKey(null);
      setProofDestId(defaultOpt?.destinationId || destinations[0]?.id || "");
      setProofMethod(
        defaultOpt?.type ??
          (topUp.preferredPaymentMethod === "wallet" ? "wallet" : "bank"),
      );
      setProofAmount(
        String(
          defaultOpt?.assignedAmount ??
            topUp.adminResponse?.approvedAmount ??
            topUp.requestedAmount,
        ),
      );
      setUtrInput("");
      setUtrStatus(null);
      setProofNote("");
      setProofAsset(null);
      setProofError(null);
    },
    [destinations],
  );

  const updateLegDraft = (destId: string, patch: Partial<LegProofDraft>) => {
    setLegDrafts((prev) => ({
      ...prev,
      [destId]: {
        ...(prev[destId] ?? {
          amount: "",
          utr: "",
          utrStatus: null,
          note: "",
          asset: null,
        }),
        ...patch,
      },
    }));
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

  const handleCheckLegUtr = async (destId: string) => {
    const utr = legDrafts[destId]?.utr?.trim();
    if (!token || !utr) return;
    try {
      const res = await checkTransactionIdApi(token, utr);
      updateLegDraft(destId, { utrStatus: { checked: true, ...res } });
    } catch (err) {
      setProofError(err instanceof Error ? err.message : "UTR check failed.");
    }
  };

  const handleSubmitSingleProof = async () => {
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
      setSubmittingLegKey("single");
      setProofError(null);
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
        }),
      ).unwrap();
      setProofTarget(null);
      void dispatch(fetchDashboardBundleThunk());
    } catch (err) {
      setProofError(
        typeof err === "string"
          ? err
          : "Could not submit payment confirmation.",
      );
    } finally {
      setSubmittingLegKey(null);
    }
  };

  const handleSubmitSplitLegs = async (
    legsToSubmit: ResolvedAssignedDestination[],
  ) => {
    if (!proofTarget || legsToSubmit.length === 0) return;

    const seenUtrs = new Set<string>();
    const prepared: {
      opt: ResolvedAssignedDestination;
      amountPaid: number;
      utr: string;
      note: string;
      asset: ProfilePhotoAsset;
    }[] = [];

    for (const opt of legsToSubmit) {
      const draft = legDrafts[opt.destinationId];
      const numPaid = Number.parseFloat(
        (draft?.amount ?? "").replace(/,/g, "").trim(),
      );
      const utr = (draft?.utr ?? "").trim();
      const asset = draft?.asset ?? null;

      if (!Number.isFinite(numPaid) || numPaid <= 0) {
        setProofError(`Enter a valid paid amount for ${opt.name}.`);
        return;
      }
      if (!utr) {
        setProofError(`Enter Transaction ID / UTR for ${opt.name}.`);
        return;
      }
      if (seenUtrs.has(utr.toLowerCase())) {
        setProofError(
          `Use a separate unique UTR for each payment (duplicate: ${utr}).`,
        );
        return;
      }
      seenUtrs.add(utr.toLowerCase());

      if (!asset) {
        setProofError(`Attach a payment screenshot for ${opt.name}.`);
        return;
      }

      prepared.push({
        opt,
        amountPaid: numPaid,
        utr,
        note: (draft?.note ?? "").trim(),
        asset,
      });
    }

    setProofError(null);
    setSubmittingLegKey(
      legsToSubmit.length === 1 ? legsToSubmit[0].destinationId : "all",
    );

    const newlySubmitted: string[] = [];
    let latestProofTarget: TopUpRequestItem = proofTarget;
    try {
      for (const leg of prepared) {
        const updatedList = await dispatch(
          submitPaymentConfirmationThunk({
            topUpRequestId: proofTarget.id,
            payload: {
              amountPaid: leg.amountPaid,
              paymentDestinationId: leg.opt.destinationId,
              paymentMethod: leg.opt.type,
              transactionId: leg.utr,
              note: leg.note || undefined,
            },
            proofAsset: leg.asset,
          }),
        ).unwrap();
        newlySubmitted.push(leg.opt.destinationId);
        const refreshed = updatedList.find((t) => t.id === proofTarget.id);
        if (refreshed) {
          latestProofTarget = refreshed;
          setProofTarget(refreshed);
        }
        setSubmittedLegIds((prev) => [
          ...new Set([...prev, leg.opt.destinationId]),
        ]);
      }

      const allAssigned = getTopUpAssignedOptions(
        latestProofTarget,
        destinations,
      );
      const remainingAfter = allAssigned.filter(
        (opt) =>
          !isLegAlreadyCovered(
            findConfirmationForDestination(
              latestProofTarget,
              opt.destinationId,
            ),
            [...submittedLegIds, ...newlySubmitted],
            opt.destinationId,
          ),
      );

      void dispatch(fetchDashboardBundleThunk());
      if (remainingAfter.length === 0) {
        setProofTarget(null);
      }
    } catch (err) {
      setProofError(
        typeof err === "string"
          ? err
          : "Could not submit payment confirmation.",
      );
      if (newlySubmitted.length > 0) {
        void dispatch(fetchDashboardBundleThunk());
      }
    } finally {
      setSubmittingLegKey(null);
    }
  };

  const renderCredentialRows = useCallback(
    (opt: ResolvedAssignedDestination) => {
      const { rows, qrCode } = buildDestinationDetailRows(
        opt.destination,
        opt.type,
        opt.name,
        opt.instructions,
      );
      return (
        <View style={styles.credentialsBlock}>
          {rows.map((row) => (
            <View
              key={`${opt.destinationId}-${row.label}`}
              style={styles.kvRow}
            >
              <Text style={styles.kvLabel}>{row.label}</Text>
              <Text style={styles.kvValue} selectable>
                {row.value}
              </Text>
            </View>
          ))}
          {qrCode ? (
            <View style={styles.qrRow}>
              <Text style={styles.kvLabel}>Scan QR</Text>
              <Image
                source={{ uri: qrCode }}
                style={styles.qrPreview}
                resizeMode="contain"
              />
            </View>
          ) : null}
        </View>
      );
    },
    [],
  );

  const destTotal = destinationsPagination.total;
  const destPage = destinationsPagination.page;
  const destTotalPages = destinationsPagination.totalPages;
  const destHasMore = destinationsPagination.hasMore;

  const modalMatchingDests = useMemo(() => {
    const q = destSearch.trim().toLowerCase();
    return destinations.filter((d) => {
      if (method !== "both" && d.type !== method) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.type.toLowerCase().includes(q) ||
        (d.bankName ?? "").toLowerCase().includes(q) ||
        (d.walletName ?? "").toLowerCase().includes(q) ||
        (d.countryName ?? "").toLowerCase().includes(q) ||
        (d.countryIso ?? "").toLowerCase().includes(q) ||
        (d.accountNumber ?? "").toLowerCase().includes(q) ||
        (d.walletId ?? "").toLowerCase().includes(q)
      );
    });
  }, [destinations, method, destSearch]);

  const serverPaginatedDests = Boolean(destHasMore || destTotalPages > 1);

  const visibleModalDests = useMemo(() => {
    if (!serverPaginatedDests && includeAllCountries) {
      return modalMatchingDests.slice(0, clientVisibleCount);
    }
    return modalMatchingDests;
  }, [serverPaginatedDests, includeAllCountries, modalMatchingDests, clientVisibleCount]);

  const hasMoreClientDests =
    !serverPaginatedDests &&
    includeAllCountries &&
    modalMatchingDests.length > visibleModalDests.length;

  const hasMoreModalDests = Boolean(destHasMore || hasMoreClientDests);

  const totalModalDestCount = serverPaginatedDests
    ? destTotal
    : modalMatchingDests.length;

  const handleLoadMoreDestinations = useCallback(() => {
    if (isLoadingDestinations || isLoadingMoreDestinations) return;
    if (destHasMore && token) {
      void dispatch(
        fetchPaymentDestinationsThunk({
          includeAllCountries,
          type: method === "both" ? undefined : method,
          search: debouncedDestSearch || undefined,
          page: destPage + 1,
          limit: includeAllCountries ? 15 : 50,
          append: true,
        }),
      );
      return;
    }
    if (hasMoreClientDests) {
      setClientVisibleCount((prev) => prev + 15);
    }
  }, [
    debouncedDestSearch,
    destHasMore,
    destPage,
    dispatch,
    hasMoreClientDests,
    includeAllCountries,
    isLoadingDestinations,
    isLoadingMoreDestinations,
    method,
    token,
  ]);

  const modalAssignedOptions = proofTarget
    ? getTopUpAssignedOptions(proofTarget, destinations)
    : [];
  const modalIsMultiSplit =
    Boolean(proofTarget) &&
    (proofTarget?.adminResponse?.destinationAllocations?.length ?? 0) >= 2;
  const modalPendingLegs = proofTarget
    ? modalAssignedOptions.filter(
        (opt) =>
          !isLegAlreadyCovered(
            findConfirmationForDestination(proofTarget, opt.destinationId),
            submittedLegIds,
            opt.destinationId,
          ),
      )
    : [];
  const selectedSingleOption =
    modalAssignedOptions.find((o) => o.destinationId === proofDestId) ??
    (() => {
      const cat = destinations.find((d) => d.id === proofDestId);
      if (!cat) return undefined;
      return {
        destinationId: cat.id,
        name: cat.name,
        type: cat.type,
        assignedAmount: null,
        destination: cat,
        instructions: cat.instructions ?? null,
      } satisfies ResolvedAssignedDestination;
    })();

  const handleLoadMoreTopUps = useCallback(() => {
    if (
      isLoadingTopUps ||
      isLoadingMoreTopUps ||
      topUpsPagination.page >= topUpsPagination.totalPages
    ) {
      return;
    }
    void dispatch(
      fetchTopUpsBundleThunk({
        includeAllCountries,
        status: statusFilter,
        page: topUpsPagination.page + 1,
        limit: topUpsPagination.limit || 20,
        append: true,
      }),
    );
  }, [
    dispatch,
    includeAllCountries,
    isLoadingMoreTopUps,
    isLoadingTopUps,
    statusFilter,
    topUpsPagination.limit,
    topUpsPagination.page,
    topUpsPagination.totalPages,
  ]);

  const topUpKeyExtractor = useCallback((item: TopUpRequestItem) => item.id, []);

  const topUpsContentStyle = useMemo(
    () => [
      styles.scrollContent,
      { paddingBottom: getBottomSafePadding(insets) },
    ],
    [insets],
  );

  const renderTopUpItem = useCallback(
    ({ item }: { item: TopUpRequestItem }) => {
      const statusStyle = getStatusAppearance(item.status);
      const assignedOptions = getTopUpAssignedOptions(item, destinations);
      const isExpanded = Boolean(expandedIds[item.id]);
      const displayAmount =
        item.adminResponse?.approvedAmount || item.requestedAmount;
      const hasSplitAllocations =
        (item.adminResponse?.destinationAllocations?.length ?? 0) >= 2;
      const pendingCount = assignedOptions.filter(
        (opt) =>
          !isLegAlreadyCovered(
            findConfirmationForDestination(item, opt.destinationId),
            [],
            opt.destinationId,
          ),
      ).length;
      const canSubmitProof =
        item.status === "AWAITING_PAYMENT" ||
        item.status === "REJECTED" ||
        (hasSplitAllocations &&
          pendingCount > 0 &&
          item.status === "PAYMENT_SUBMITTED");

      const summarySubtitle = hasSplitAllocations
        ? `${assignedOptions.length} split accounts (${assignedOptions.length - pendingCount}/${assignedOptions.length} sent)`
        : assignedOptions.length === 1
          ? `Pay to ${assignedOptions[0].name}`
          : item.preferredPaymentMethod.toUpperCase();

      return (
        <View style={styles.requestCard}>
          <View
            style={[
              styles.cardAccentBar,
              { backgroundColor: statusStyle.stripe },
            ]}
          />

          <View style={styles.cardBody}>
            {/* Main Compact Header Row */}
            <Pressable
              style={styles.cardHeaderPress}
              onPress={() => toggleExpanded(item.id)}
            >
              <View style={styles.cardHeaderLeft}>
                <Text style={styles.cardAmount}>
                  {formatAmountForCurrency(displayAmount, currency)}
                </Text>
                <Text style={styles.cardMetaLine} numberOfLines={1}>
                  {item.topUpId} • {formatDateTimeLabel(item.createdAt)}
                </Text>
                <Text style={styles.cardSubMeta} numberOfLines={1}>
                  {summarySubtitle}
                </Text>
              </View>

              <View style={styles.cardHeaderRight}>
                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: statusStyle.bg },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: statusStyle.text },
                    ]}
                  >
                    {statusStyle.label}
                  </Text>
                </View>
                <View style={styles.chevronCircle}>
                  <Ionicons
                    name={isExpanded ? "chevron-up" : "chevron-down"}
                    size={15}
                    color="#4B5563"
                  />
                </View>
              </View>
            </Pressable>

            {/* Collapsible Request Details Dropdown */}
            {isExpanded ? (
              <View style={styles.dropdownPanel}>
                <View style={styles.dropdownSection}>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>Requested</Text>
                    <Text style={styles.kvValue}>
                      {formatAmountForCurrency(item.requestedAmount, currency)}
                    </Text>
                  </View>
                  {item.adminResponse?.approvedAmount ? (
                    <View style={styles.kvRow}>
                      <Text style={styles.kvLabel}>Approved</Text>
                      <Text style={styles.kvValue}>
                        {formatAmountForCurrency(
                          item.adminResponse.approvedAmount,
                          currency,
                        )}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>Method</Text>
                    <Text style={styles.kvValue}>
                      {item.preferredPaymentMethod.toUpperCase()}
                    </Text>
                  </View>
                  {item.notes ? (
                    <View style={styles.kvRow}>
                      <Text style={styles.kvLabel}>Your Note</Text>
                      <Text style={styles.kvValue}>{item.notes}</Text>
                    </View>
                  ) : null}
                  {item.adminResponse?.adminMessage ? (
                    <View style={styles.kvRow}>
                      <Text style={styles.kvLabel}>Admin Note</Text>
                      <Text style={styles.kvValueAccent}>
                        {item.adminResponse.adminMessage}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {assignedOptions.length > 0 ? (
                  <View style={styles.accountsBlock}>
                    <Text style={styles.dropdownSectionTitle}>
                      {hasSplitAllocations
                        ? "Split Payment Accounts"
                        : "Company Payment Account"}
                    </Text>

                    {assignedOptions.map((opt, idx) => {
                      const legConf = findConfirmationForDestination(
                        item,
                        opt.destinationId,
                      );
                      const covered = isLegAlreadyCovered(
                        legConf,
                        [],
                        opt.destinationId,
                      );

                      return (
                        <View
                          key={opt.destinationId}
                          style={[
                            styles.accountItem,
                            idx > 0 ? styles.accountItemDivider : null,
                          ]}
                        >
                          <View style={styles.accountItemTop}>
                            <View style={styles.accountNameRow}>
                              <Text
                                style={styles.accountName}
                                numberOfLines={1}
                              >
                                {opt.name}
                              </Text>
                              <Text style={styles.accountTypeLabel}>
                                {opt.type === "bank" ? "Bank" : "Wallet"}
                              </Text>
                            </View>

                            {opt.assignedAmount != null ? (
                              <Text style={styles.accountAmount}>
                                {formatAmountForCurrency(
                                  opt.assignedAmount,
                                  currency,
                                )}
                              </Text>
                            ) : null}
                          </View>

                          {renderCredentialRows(opt)}

                          {legConf ? (
                            <Text
                              style={[
                                styles.legReceiptText,
                                legConf.status === "APPROVED"
                                  ? styles.legTextSuccess
                                  : legConf.status === "REJECTED"
                                    ? styles.legTextError
                                    : styles.legTextPending,
                              ]}
                            >
                              {legConf.status === "APPROVED"
                                ? `Approved • ${formatAmountForCurrency(legConf.amountPaid, currency)} • UTR ${legConf.transactionId}`
                                : legConf.status === "REJECTED"
                                  ? `Rejected: ${legConf.rejectionReason || "Re-upload required"}`
                                  : `Proof submitted • ${formatAmountForCurrency(legConf.amountPaid, currency)} • UTR ${legConf.transactionId}`}
                            </Text>
                          ) : null}

                          {!covered && hasSplitAllocations && canSubmitProof ? (
                            <Pressable
                              style={styles.inlineUploadLink}
                              onPress={() =>
                                openProofModal(item, opt.destinationId)
                              }
                            >
                              <Ionicons
                                name="cloud-upload-outline"
                                size={14}
                                color="#2621F3"
                              />
                              <Text style={styles.inlineUploadLinkText}>
                                Upload proof for {opt.name}
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                ) : (item.confirmations ?? []).length > 0 ? (
                  <View style={styles.accountsBlock}>
                    <Text style={styles.dropdownSectionTitle}>
                      Submitted Confirmations
                    </Text>
                    {(item.confirmations ?? []).map((conf, idx) => (
                      <View
                        key={conf.id}
                        style={[
                          styles.kvRow,
                          idx > 0 ? styles.accountItemDivider : null,
                        ]}
                      >
                        <Text style={styles.kvLabel}>
                          {conf.status.replace(/_/g, " ")}
                        </Text>
                        <Text style={styles.kvValue}>
                          {formatAmountForCurrency(conf.amountPaid, currency)}{" "}
                          • UTR {conf.transactionId}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Primary Action CTA when action needed */}
            {canSubmitProof ? (
              <Pressable
                style={styles.primaryCtaBtn}
                onPress={() => openProofModal(item)}
              >
                <Ionicons name="receipt-outline" size={15} color="#FFFFFF" />
                <Text style={styles.primaryCtaText}>
                  {hasSplitAllocations
                    ? pendingCount > 1
                      ? `Submit ${pendingCount} Payment Proofs`
                      : "Upload Remaining Payment Proof"
                    : "Submit Payment Proof"}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      );
    },
    [
      currency,
      destinations,
      expandedIds,
      openProofModal,
      renderCredentialRows,
      toggleExpanded,
    ],
  );

  const topUpsListHeader = useMemo(
    () => (
      <>
        <VendorSubScreenHeader
          title="Top-Ups"
          subtitle="Wallet funding & payment proofs"
          rightSlot={
            <Pressable
              style={styles.newRequestBtn}
              onPress={() => {
                setCreateError(null);
                setClientVisibleCount(15);
                setCreateOpen(true);
              }}
            >
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text style={styles.newRequestBtnText}>Request</Text>
            </Pressable>
          }
        />

        <View style={styles.topToolbar}>
          <Text style={styles.countLabel}>
            {topUpsPagination.total || topUps.length}{" "}
            {(topUpsPagination.total || topUps.length) === 1
              ? "Request"
              : "Requests"}
          </Text>
          <Pressable
            style={styles.scopeChip}
            onPress={() => {
              setIncludeAllCountries((prev) => !prev);
              setClientVisibleCount(15);
            }}
          >
            {includeAllCountries ? (
              <Ionicons name="globe-outline" size={13} color="#374151" />
            ) : (
              <Text style={styles.scopeChipFlag}>{myCountryFlag}</Text>
            )}
            <Text style={styles.scopeChipText} numberOfLines={1}>
              {includeAllCountries ? "All Countries" : myCountryLabel}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.statusChipsRow}
        >
          {TOPUP_STATUS_CHIPS.map((chip) => {
            const active = statusFilter === chip.key;
            return (
              <Pressable
                key={chip.key}
                style={[styles.statusChip, active ? styles.statusChipActive : null]}
                onPress={() => setStatusFilter(chip.key)}
              >
                <Text
                  style={[
                    styles.statusChipText,
                    active ? styles.statusChipTextActive : null,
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
      includeAllCountries,
      myCountryFlag,
      myCountryLabel,
      statusFilter,
      topUps.length,
      topUpsPagination.total,
    ],
  );

  const topUpsListEmpty = useMemo(
    () =>
      isLoadingTopUps ? (
        <CardListSkeleton count={4} />
      ) : (
        <View style={styles.emptyState}>
          <Ionicons name="wallet-outline" size={28} color="#94A3B8" />
          <Text style={styles.emptyTitle}>No top-up requests match</Text>
          <Text style={styles.emptySubtitle}>
            Tap + Request above to fund your wallet balance or reset filter.
          </Text>
        </View>
      ),
    [isLoadingTopUps],
  );

  const topUpsListFooter = useMemo(() => {
    if (topUpsPagination.page >= topUpsPagination.totalPages) return undefined;
    return (
      <Pressable
        style={styles.loadMoreBtn}
        disabled={isLoadingMoreTopUps}
        onPress={handleLoadMoreTopUps}
      >
        {isLoadingMoreTopUps ? (
          <ActivityIndicator size="small" color="#2621F3" />
        ) : (
          <Text style={styles.loadMoreBtnText}>
            Load More Top-Ups ({topUps.length} / {topUpsPagination.total})
          </Text>
        )}
      </Pressable>
    );
  }, [
    handleLoadMoreTopUps,
    isLoadingMoreTopUps,
    topUps.length,
    topUpsPagination.page,
    topUpsPagination.total,
    topUpsPagination.totalPages,
  ]);

  const destKeyExtractor = useCallback(
    (item: CompanyPaymentDestination) => item.id,
    [],
  );

  const renderDestItem = useCallback(
    ({ item: dest }: { item: CompanyPaymentDestination }) => {
      const chosen = selectedDestIds.includes(dest.id);
      const countryPrefix =
        includeAllCountries && dest.countryIso ? `${dest.countryIso} · ` : "";
      return (
        <Pressable
          style={[styles.optionRow, chosen ? styles.optionRowActive : null]}
          onPress={() => toggleDest(dest.id)}
        >
          <Ionicons
            name={chosen ? "checkbox" : "square-outline"}
            size={18}
            color={chosen ? "#2621F3" : "#9CA3AF"}
          />
          <Text style={styles.optionRowText} numberOfLines={1}>
            {dest.name}
          </Text>
          <Text style={styles.optionRowType}>
            {countryPrefix}
            {dest.type === "bank" ? "Bank" : "Wallet"}
          </Text>
        </Pressable>
      );
    },
    [includeAllCountries, selectedDestIds, toggleDest],
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <FlatList
        data={topUps}
        keyExtractor={topUpKeyExtractor}
        renderItem={renderTopUpItem}
        ListHeaderComponent={topUpsListHeader}
        ListEmptyComponent={topUpsListEmpty}
        ListFooterComponent={topUpsListFooter}
        contentContainerStyle={topUpsContentStyle}
        showsVerticalScrollIndicator={false}
        onEndReached={handleLoadMoreTopUps}
        onEndReachedThreshold={0.35}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      />

      {/* Create Top-Up Sheet Modal */}
      <Modal
        visible={createOpen}
        transparent
        animationType="slide"
        onRequestClose={closeCreateModal}
      >
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.sheetCard}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>New Top-Up Request</Text>
              <Pressable
                onPress={closeCreateModal}
                hitSlop={8}
                style={styles.closeIconBtn}
              >
                <Ionicons name="close" size={20} color="#4B5563" />
              </Pressable>
            </View>

            <FlatList
              data={visibleModalDests}
              keyExtractor={destKeyExtractor}
              renderItem={renderDestItem}
              style={styles.modalScrollList}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              onEndReached={handleLoadMoreDestinations}
              onEndReachedThreshold={0.35}
              initialNumToRender={12}
              maxToRenderPerBatch={12}
              windowSize={7}
              removeClippedSubviews={false}
              contentContainerStyle={{
                paddingBottom: getBottomSafePadding(insets, 48),
              }}
              ListHeaderComponent={
                <View>
                  <View style={styles.currencyInputRow}>
                    <Text style={styles.currencyPrefix}>₹</Text>
                    <TextInput
                      style={styles.currencyInput}
                      placeholder="0.00"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="decimal-pad"
                      value={amountInput}
                      onChangeText={setAmountInput}
                    />
                  </View>

                  <Text style={styles.fieldLabel}>Preferred Payment Method</Text>
                  <View style={styles.segmentRow}>
                    {METHOD_OPTIONS.map((opt) => {
                      const active = method === opt.key;
                      return (
                        <Pressable
                          key={opt.key}
                          style={[
                            styles.segmentBtn,
                            active ? styles.segmentBtnActive : null,
                          ]}
                          onPress={() => {
                            setMethod(opt.key);
                            setClientVisibleCount(15);
                          }}
                        >
                          <Text
                            style={[
                              styles.segmentText,
                              active ? styles.segmentTextActive : null,
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={styles.destLabelRow}>
                    <Text style={styles.destLabelText}>
                      Preferred Company Account (
                      {isLoadingDestinations && visibleModalDests.length === 0
                        ? "Loading..."
                        : `${visibleModalDests.length}${
                            totalModalDestCount > visibleModalDests.length
                              ? ` of ${totalModalDestCount}`
                              : ""
                          } Available`}
                      )
                    </Text>
                    <Pressable
                      style={styles.destScopePill}
                      onPress={() => {
                        setIncludeAllCountries((prev) => !prev);
                        setClientVisibleCount(15);
                      }}
                      hitSlop={6}
                    >
                      {includeAllCountries ? (
                        <Ionicons name="globe-outline" size={12} color="#2621F3" />
                      ) : (
                        <Text style={styles.destScopeFlag}>{myCountryFlag}</Text>
                      )}
                      <Text style={styles.destScopeText} numberOfLines={1}>
                        {includeAllCountries ? "All Countries" : myCountryLabel}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.destSearchWrap}>
                    <Ionicons name="search-outline" size={16} color="#9CA3AF" />
                    <TextInput
                      style={styles.destSearchInputInner}
                      placeholder="Search bank, wallet or country..."
                      placeholderTextColor="#9CA3AF"
                      value={destSearch}
                      onChangeText={setDestSearch}
                      returnKeyType="search"
                      autoCorrect={false}
                    />
                    {destSearch.length > 0 ? (
                      <Pressable onPress={() => setDestSearch("")} hitSlop={8}>
                        <Ionicons name="close-circle" size={16} color="#9CA3AF" />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              }
              ListEmptyComponent={
                isLoadingDestinations ? (
                  <View style={styles.destEmptyBox}>
                    <ActivityIndicator size="small" color="#2621F3" />
                    <Text style={styles.destEmptyText}>
                      Loading payment destinations...
                    </Text>
                  </View>
                ) : (
                  <View style={styles.destEmptyBox}>
                    <Text style={styles.destEmptyText}>
                      {destSearch.trim()
                        ? `No banks or wallets match "${destSearch.trim()}".`
                        : "No matching banks or wallets available."}
                    </Text>
                    {destSearch.trim() ? (
                      <Pressable
                        style={styles.destResetBtn}
                        onPress={() => setDestSearch("")}
                      >
                        <Text style={styles.destResetBtnText}>Clear search</Text>
                      </Pressable>
                    ) : null}
                  </View>
                )
              }
              ListFooterComponent={
                <View style={styles.modalFooterWrap}>
                  {isLoadingMoreDestinations ? (
                    <View style={styles.destFooterLoading}>
                      <ActivityIndicator size="small" color="#2621F3" />
                      <Text style={styles.destFooterText}>
                        Loading more...
                      </Text>
                    </View>
                  ) : hasMoreModalDests ? (
                    <Pressable
                      style={styles.destFooterBtn}
                      onPress={handleLoadMoreDestinations}
                    >
                      <Text style={styles.destFooterBtnText}>
                        Load more ({visibleModalDests.length} /{" "}
                        {totalModalDestCount})
                      </Text>
                    </Pressable>
                  ) : null}

                  <TextInput
                    style={styles.inputField}
                    placeholder="Note for finance team (optional)"
                    placeholderTextColor="#9CA3AF"
                    value={notes}
                    onChangeText={setNotes}
                  />

                  {createError ? (
                    <Text style={styles.errorText}>{createError}</Text>
                  ) : null}

                  <Pressable
                    style={styles.submitBtn}
                    onPress={handleCreateTopUp}
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>Send Top-Up Request</Text>
                    )}
                  </Pressable>
                </View>
              }
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Submit Payment Proof Sheet Modal */}
      <Modal
        visible={Boolean(proofTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setProofTarget(null)}
      >
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={[styles.sheetCard, { maxHeight: "90%" }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>
                {modalIsMultiSplit
                  ? "Submit Split Payment Proofs"
                  : "Submit Payment Proof"}
              </Text>
              <Pressable
                onPress={() => setProofTarget(null)}
                hitSlop={8}
                style={styles.closeIconBtn}
              >
                <Ionicons name="close" size={20} color="#4B5563" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                paddingBottom: getBottomSafePadding(insets, 48),
              }}
            >
              {modalIsMultiSplit && proofTarget ? (
                <>
                  <Text style={styles.sheetHint}>
                    Upload each bank/wallet payment screenshot and its unique UTR
                    reference separately.
                  </Text>

                  {modalAssignedOptions.map((opt, idx) => {
                    const existingConf = findConfirmationForDestination(
                      proofTarget,
                      opt.destinationId,
                    );
                    const covered = isLegAlreadyCovered(
                      existingConf,
                      submittedLegIds,
                      opt.destinationId,
                    );
                    const draft = legDrafts[opt.destinationId] ?? {
                      amount: String(opt.assignedAmount ?? ""),
                      utr: "",
                      utrStatus: null,
                      note: "",
                      asset: null,
                    };

                    return (
                      <View
                        key={opt.destinationId}
                        style={styles.legSection}
                      >
                        <View style={styles.accountItemTop}>
                          <Text style={styles.legHeaderTitle}>
                            {idx + 1}. {opt.name}
                          </Text>
                          {opt.assignedAmount != null ? (
                            <Text style={styles.accountAmount}>
                              {formatAmountForCurrency(
                                opt.assignedAmount,
                                currency,
                              )}
                            </Text>
                          ) : null}
                        </View>

                        {renderCredentialRows(opt)}

                        {covered ? (
                          <Text style={[styles.legReceiptText, styles.legTextSuccess]}>
                            Submitted{" "}
                            {existingConf
                              ? `• UTR ${existingConf.transactionId}`
                              : ""}
                          </Text>
                        ) : (
                          <>
                            <TextInput
                              style={styles.inputField}
                              placeholder="Amount Paid (INR ₹)"
                              placeholderTextColor="#9CA3AF"
                              keyboardType="decimal-pad"
                              value={draft.amount}
                              onChangeText={(txt) =>
                                updateLegDraft(opt.destinationId, {
                                  amount: txt,
                                })
                              }
                            />

                            <View style={styles.utrRow}>
                              <TextInput
                                style={[
                                  styles.inputField,
                                  { flex: 1, marginBottom: 0 },
                                ]}
                                placeholder="UTR / Reference ID *"
                                placeholderTextColor="#9CA3AF"
                                value={draft.utr}
                                onChangeText={(txt) =>
                                  updateLegDraft(opt.destinationId, {
                                    utr: txt,
                                    utrStatus: null,
                                  })
                                }
                              />
                              <Pressable
                                style={styles.verifyUtrBtn}
                                onPress={() =>
                                  void handleCheckLegUtr(opt.destinationId)
                                }
                              >
                                <Text style={styles.verifyUtrText}>Verify</Text>
                              </Pressable>
                            </View>

                            {draft.utrStatus ? (
                              <Text
                                style={[
                                  styles.utrFeedback,
                                  {
                                    color: draft.utrStatus.isUnique
                                      ? "#15803D"
                                      : "#DC2626",
                                  },
                                ]}
                              >
                                {draft.utrStatus.message}
                              </Text>
                            ) : null}

                            <TextInput
                              style={styles.inputField}
                              placeholder="Note (optional)"
                              placeholderTextColor="#9CA3AF"
                              value={draft.note}
                              onChangeText={(txt) =>
                                updateLegDraft(opt.destinationId, { note: txt })
                              }
                            />

                            <Pressable
                              style={styles.uploadDropzone}
                              onPress={async () => {
                                const picked = await pickProfilePhotoAsset({
                                  allowsEditing: false,
                                });
                                if (picked) {
                                  updateLegDraft(opt.destinationId, {
                                    asset: picked,
                                  });
                                  setProofError(null);
                                }
                              }}
                            >
                              <Ionicons
                                name={
                                  draft.asset
                                    ? "checkmark-circle"
                                    : "image-outline"
                                }
                                size={18}
                                color={draft.asset ? "#15803D" : "#2621F3"}
                              />
                              <Text
                                style={[
                                  styles.uploadDropzoneText,
                                  draft.asset
                                    ? { color: "#15803D" }
                                    : undefined,
                                ]}
                                numberOfLines={1}
                              >
                                {draft.asset
                                  ? `Screenshot attached (${draft.asset.fileName || "Ready"})`
                                  : `Attach ${opt.name} receipt screenshot *`}
                              </Text>
                            </Pressable>

                            {draft.asset?.uri ? (
                              <Image
                                source={{ uri: draft.asset.uri }}
                                style={styles.proofPreviewThumb}
                                resizeMode="cover"
                              />
                            ) : null}

                            {modalPendingLegs.length > 1 ? (
                              <Pressable
                                style={styles.secondaryLegBtn}
                                onPress={() => void handleSubmitSplitLegs([opt])}
                                disabled={isSaving || Boolean(submittingLegKey)}
                              >
                                {submittingLegKey === opt.destinationId ? (
                                  <ActivityIndicator
                                    size="small"
                                    color="#2621F3"
                                  />
                                ) : (
                                  <Text style={styles.secondaryLegBtnText}>
                                    Submit {opt.name} Only
                                  </Text>
                                )}
                              </Pressable>
                            ) : null}
                          </>
                        )}
                      </View>
                    );
                  })}

                  {proofError ? (
                    <Text style={styles.errorText}>{proofError}</Text>
                  ) : null}

                  {modalPendingLegs.length > 0 ? (
                    <Pressable
                      style={styles.submitBtn}
                      onPress={() =>
                        void handleSubmitSplitLegs(modalPendingLegs)
                      }
                      disabled={isSaving || Boolean(submittingLegKey)}
                    >
                      {submittingLegKey === "all" ||
                      (submittingLegKey && modalPendingLegs.length === 1) ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.submitBtnText}>
                          {modalPendingLegs.length > 1
                            ? `Submit All ${modalPendingLegs.length} Proofs`
                            : "Submit Payment Proof"}
                        </Text>
                      )}
                    </Pressable>
                  ) : null}
                </>
              ) : (
                <>
                  {selectedSingleOption ? (
                    <View style={styles.legSection}>
                      <Text style={styles.fieldLabel}>
                        Pay To {selectedSingleOption.name}
                      </Text>
                      {renderCredentialRows(selectedSingleOption)}
                    </View>
                  ) : null}

                  {modalAssignedOptions.length > 1 ? (
                    <>
                      <Text style={styles.fieldLabel}>
                        Select Destination Paid *
                      </Text>
                      {modalAssignedOptions.map((alloc) => {
                        const active = proofDestId === alloc.destinationId;
                        return (
                          <Pressable
                            key={alloc.destinationId}
                            style={[
                              styles.optionRow,
                              active ? styles.optionRowActive : null,
                            ]}
                            onPress={() => {
                              setProofDestId(alloc.destinationId);
                              if (alloc.type) setProofMethod(alloc.type);
                              if (alloc.assignedAmount != null) {
                                setProofAmount(String(alloc.assignedAmount));
                              }
                            }}
                          >
                            <Ionicons
                              name={
                                active ? "radio-button-on" : "radio-button-off"
                              }
                              size={18}
                              color={active ? "#2621F3" : "#9CA3AF"}
                            />
                            <Text style={styles.optionRowText} numberOfLines={1}>
                              {alloc.name}
                            </Text>
                            <Text style={styles.optionRowType}>
                              {alloc.assignedAmount != null
                                ? formatAmountForCurrency(
                                    alloc.assignedAmount,
                                    currency,
                                  )
                                : alloc.type}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </>
                  ) : null}

                  <TextInput
                    style={styles.inputField}
                    placeholder="Amount Paid (INR ₹)"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="decimal-pad"
                    value={proofAmount}
                    onChangeText={setProofAmount}
                  />

                  <View style={styles.utrRow}>
                    <TextInput
                      style={[styles.inputField, { flex: 1, marginBottom: 0 }]}
                      placeholder="UTR / Reference ID *"
                      placeholderTextColor="#9CA3AF"
                      value={utrInput}
                      onChangeText={(txt) => {
                        setUtrInput(txt);
                        setUtrStatus(null);
                      }}
                    />
                    <Pressable
                      style={styles.verifyUtrBtn}
                      onPress={handleCheckUtr}
                    >
                      <Text style={styles.verifyUtrText}>Verify</Text>
                    </Pressable>
                  </View>

                  {utrStatus ? (
                    <Text
                      style={[
                        styles.utrFeedback,
                        {
                          color: utrStatus.isUnique ? "#15803D" : "#DC2626",
                        },
                      ]}
                    >
                      {utrStatus.message}
                    </Text>
                  ) : null}

                  <TextInput
                    style={styles.inputField}
                    placeholder="Payment note (optional)"
                    placeholderTextColor="#9CA3AF"
                    value={proofNote}
                    onChangeText={setProofNote}
                  />

                  <Pressable
                    style={styles.uploadDropzone}
                    onPress={async () => {
                      const picked = await pickProfilePhotoAsset({
                        allowsEditing: false,
                      });
                      if (picked) {
                        setProofAsset(picked);
                        setProofError(null);
                      }
                    }}
                  >
                    <Ionicons
                      name={proofAsset ? "checkmark-circle" : "image-outline"}
                      size={18}
                      color={proofAsset ? "#15803D" : "#2621F3"}
                    />
                    <Text
                      style={[
                        styles.uploadDropzoneText,
                        proofAsset ? { color: "#15803D" } : undefined,
                      ]}
                      numberOfLines={1}
                    >
                      {proofAsset
                        ? `Screenshot attached (${proofAsset.fileName || "Ready"})`
                        : "Attach payment receipt screenshot *"}
                    </Text>
                  </Pressable>

                  {proofAsset?.uri ? (
                    <Image
                      source={{ uri: proofAsset.uri }}
                      style={styles.proofPreviewThumb}
                      resizeMode="cover"
                    />
                  ) : null}

                  {proofError ? (
                    <Text style={styles.errorText}>{proofError}</Text>
                  ) : null}

                  <Pressable
                    style={styles.submitBtn}
                    onPress={() => void handleSubmitSingleProof()}
                    disabled={isSaving || Boolean(submittingLegKey)}
                  >
                    {isSaving || submittingLegKey === "single" ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>
                        Submit Payment Proof
                      </Text>
                    )}
                  </Pressable>
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F9FAFB",
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
  },
  newRequestBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#2621F3",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  newRequestBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  topToolbar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  countLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#6B7280",
  },
  scopeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    maxWidth: 195,
  },
  scopeChipFlag: {
    fontSize: 13,
  },
  scopeChipText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#374151",
    flexShrink: 1,
  },
  emptyState: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#F1F5F9",
    paddingVertical: 32,
    paddingHorizontal: 20,
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: "#111827",
  },
  emptySubtitle: {
    fontSize: 12.5,
    color: "#6B7280",
    textAlign: "center",
  },
  requestCard: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#F1F5F9",
    marginBottom: 12,
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardAccentBar: {
    width: 4,
  },
  cardBody: {
    flex: 1,
    padding: 14,
  },
  cardHeaderPress: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  cardHeaderLeft: {
    flex: 1,
  },
  cardAmount: {
    fontSize: 18,
    fontWeight: "800",
    color: "#111827",
    letterSpacing: -0.3,
  },
  cardMetaLine: {
    fontSize: 11.5,
    fontWeight: "500",
    color: "#6B7280",
    marginTop: 2,
  },
  cardSubMeta: {
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
    marginTop: 4,
  },
  cardHeaderRight: {
    alignItems: "flex-end",
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  chevronCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  dropdownPanel: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
    gap: 12,
  },
  dropdownSection: {
    gap: 6,
  },
  dropdownSectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 4,
  },
  kvRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  kvLabel: {
    fontSize: 12,
    color: "#6B7280",
    fontWeight: "500",
    minWidth: 84,
  },
  kvValue: {
    fontSize: 12,
    color: "#111827",
    fontWeight: "600",
    flex: 1,
    textAlign: "right",
  },
  kvValueAccent: {
    fontSize: 12,
    color: "#2621F3",
    fontWeight: "600",
    flex: 1,
    textAlign: "right",
  },
  accountsBlock: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
    gap: 6,
  },
  accountItem: {
    gap: 6,
  },
  accountItemDivider: {
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  accountItemTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  accountNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  accountName: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111827",
    flexShrink: 1,
  },
  accountTypeLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#6B7280",
  },
  accountAmount: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#111827",
  },
  credentialsBlock: {
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: "#E2E8F0",
    gap: 4,
  },
  qrRow: {
    marginTop: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  qrPreview: {
    width: 96,
    height: 96,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#FFFFFF",
  },
  legReceiptText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  legTextSuccess: {
    color: "#15803D",
  },
  legTextPending: {
    color: "#B45309",
  },
  legTextError: {
    color: "#B91C1C",
  },
  inlineUploadLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingTop: 2,
  },
  inlineUploadLinkText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2621F3",
  },
  primaryCtaBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#2621F3",
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 12,
  },
  primaryCtaText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheetCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: "86%",
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D1D5DB",
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#111827",
    flex: 1,
  },
  closeIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetHint: {
    fontSize: 12.5,
    color: "#6B7280",
    marginBottom: 14,
    lineHeight: 18,
  },
  currencyInputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  currencyPrefix: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111827",
    marginRight: 6,
  },
  currencyInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: "700",
    color: "#111827",
    paddingVertical: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    marginBottom: 8,
  },
  segmentRow: {
    flexDirection: "row",
    backgroundColor: "#F3F4F6",
    borderRadius: 10,
    padding: 3,
    gap: 4,
    marginBottom: 14,
  },
  segmentBtn: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: "center",
  },
  segmentBtnActive: {
    backgroundColor: "#FFFFFF",
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#6B7280",
  },
  segmentTextActive: {
    color: "#111827",
    fontWeight: "700",
  },
  destLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },
  destLabelText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    flex: 1,
  },
  destScopePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#EEF2FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
    maxWidth: 130,
  },
  destScopeFlag: {
    fontSize: 11,
  },
  destScopeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#2621F3",
    flexShrink: 1,
  },
  destSearchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 10,
    paddingHorizontal: 11,
    marginBottom: 8,
  },
  destSearchInputInner: {
    flex: 1,
    paddingVertical: 9,
    fontSize: 13,
    color: "#111827",
  },
  destEmptyBox: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 18,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    marginBottom: 12,
  },
  destEmptyText: {
    fontSize: 12.5,
    color: "#6B7280",
    textAlign: "center",
  },
  destResetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "#EEF2FF",
  },
  destResetBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2621F3",
  },
  destFooterLoading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
  },
  destFooterText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#4B5563",
  },
  destFooterBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#F5F7FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
    marginTop: 2,
    marginBottom: 4,
  },
  destFooterBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#2621F3",
  },
  destSelectList: {
    maxHeight: 215,
    marginBottom: 12,
  },
  modalScrollList: {
    flexShrink: 1,
  },
  modalFooterWrap: {
    paddingTop: 6,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#F1F5F9",
    backgroundColor: "#FFFFFF",
    marginBottom: 6,
  },
  optionRowActive: {
    backgroundColor: "#F5F7FF",
    borderColor: "#C7D2FE",
  },
  optionRowText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#111827",
    flex: 1,
  },
  optionRowType: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#6B7280",
  },
  inputField: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13.5,
    color: "#111827",
    marginBottom: 10,
  },
  legSection: {
    paddingBottom: 14,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    gap: 10,
  },
  legHeaderTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
    flex: 1,
  },
  utrRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  verifyUtrBtn: {
    backgroundColor: "#111827",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
  },
  verifyUtrText: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "700",
  },
  utrFeedback: {
    fontSize: 12,
    fontWeight: "600",
  },
  uploadDropzone: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#C7D2FE",
    backgroundColor: "#F8FAFF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  uploadDropzoneText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#2621F3",
    flex: 1,
  },
  proofPreviewThumb: {
    width: "100%",
    height: 120,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
  },
  secondaryLegBtn: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
  },
  secondaryLegBtnText: {
    color: "#111827",
    fontSize: 12.5,
    fontWeight: "700",
  },
  errorText: {
    fontSize: 12.5,
    color: "#DC2626",
    marginBottom: 10,
    fontWeight: "500",
  },
  submitBtn: {
    backgroundColor: "#2621F3",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  submitBtnText: {
    color: "#FFFFFF",
    fontSize: 14.5,
    fontWeight: "700",
  },
  statusChipsRow: {
    gap: 8,
    marginBottom: 12,
  },
  statusChip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  statusChipActive: {
    backgroundColor: "#2621F3",
    borderColor: "#2621F3",
  },
  statusChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#4B5563",
  },
  statusChipTextActive: {
    color: "#FFFFFF",
  },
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
  loadMoreBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#2621F3",
  },
});

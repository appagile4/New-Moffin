import React from "react";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BalanceHeroCard } from "@/components/vendor/BalanceHeroCard";
import { VendorHeaderBar } from "@/components/vendor/VendorHeaderBar";
import { VendorTransactionsExplorer } from "@/components/vendor/VendorTransactionsExplorer";
import { useAppSelector } from "@/store/hooks";
import { computeWalletSummary } from "@/utils/walletMetrics";

export default function VendorCommissionScreen() {
  const { transactions, period } = useAppSelector(
    (state) => state.vendorWallet
  );
  const summary = computeWalletSummary(transactions, period);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <VendorHeaderBar pendingCount={summary.pendingCount} />
        <BalanceHeroCard
          totalBalanceUsd={summary.totalBalanceUsd}
          variant="compact"
        />
        <VendorTransactionsExplorer
          initialCategory="topup"
          allowApprovalOnPending={false}
        />
      </ScrollView>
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
    paddingTop: 10,
    paddingBottom: 24,
  },
});

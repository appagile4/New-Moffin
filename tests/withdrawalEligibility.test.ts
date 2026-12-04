import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { disconnectDatabase, prisma } from "../src/config/database.js";
import { env } from "../src/config/env.js";
import { seedDefaultTiers } from "../src/services/tier.service.js";
import {
  getKolkataDate,
  getOrCreateMonthlyRecord,
  recalculateVendorMonthlyTier,
  setManualCommission,
} from "../src/services/tierCalculation.service.js";

const runWithdrawalEligibilityTests = async () => {
  const createdVendorIds: string[] = [];
  const createdDestIds: string[] = [];
  const superAdminId = crypto.randomUUID();
  let server: Server | null = null;

  const createVerifiedApprovedVendor = async (suffix: string) => {
    const hash = await bcrypt.hash("Pass@12345", 10);
    const vendor = await prisma.vendor.create({
      data: {
        firstName: "QA",
        lastName: `Elig-${suffix}`,
        email: `qa_elig_${suffix}_${Date.now()}@qa_audit.test`,
        passwordHash: hash,
        mobileNumber: `+9198${String(Math.floor(10000000 + Math.random() * 89999999))}`,
        verificationStatus: "approved",
        isActive: true,
        isEmailVerified: true,
      },
    });
    createdVendorIds.push(vendor.id);

    const bank = await prisma.vendorBankAccount.create({
      data: {
        vendorId: vendor.id,
        accountNumber: `10002000300${Math.floor(10 + Math.random() * 89)}`,
        ifscCode: "HDFC0001234",
        bankName: "HDFC Bank",
        accountHolderName: `${vendor.firstName} ${vendor.lastName}`,
        branchName: "MG Road",
        isDefault: true,
        isActive: true,
      },
    });

    const wallet = await prisma.vendorWallet.create({
      data: {
        vendorId: vendor.id,
        balance: 50000,
        commissionBalance: 0,
        totalCommissionEarned: 0,
        isActive: true,
      },
    });

    const token = jwt.sign(
      {
        id: vendor.id,
        role: "vendor",
        email: vendor.email,
        firstName: vendor.firstName,
        lastName: vendor.lastName,
      },
      env.jwtSecret,
      { expiresIn: "1h" }
    );

    return { vendor, bank, wallet, token };
  };

  const recordVerifiedMonthlyTopUp = async (
    vendorId: string,
    destId: string,
    year: number,
    month: number,
    amount: number,
    tag: string
  ) => {
    const dt = new Date(Date.UTC(year, month - 1, 15, 6, 0, 0));
    const topUp = await prisma.topUpRequest.create({
      data: {
        topUpId: `QA-TOP-${tag}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        vendorId,
        requestedAmount: amount,
        preferredPaymentMethod: "bank",
        requestedDestinationIds: [destId],
        status: "COMPLETED",
        adminResponse: { approvedAmount: amount },
        createdAt: dt,
      },
    });
    await prisma.paymentConfirmation.create({
      data: {
        confirmationId: `QA-CNF-${tag}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        topUpRequestId: topUp.id,
        vendorId,
        amountPaid: amount,
        paymentDestinationId: destId,
        paymentMethod: "bank",
        transactionId: `QA-UTR-${tag}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        transactionDate: dt,
        paymentProof: "https://example.com/qa-proof.png",
        status: "APPROVED",
        verifiedAt: dt,
        createdAt: dt,
      },
    });
    return recalculateVendorMonthlyTier(vendorId, {
      targetYear: year,
      targetMonth: month,
    });
  };

  try {
    await seedDefaultTiers();

    const dest = await prisma.paymentDestination.create({
      data: {
        type: "bank",
        name: `QA Audit Bank ${Date.now()}`,
        bankName: "Axis Bank",
        accountNumber: "554433221100",
        ifscCode: "UTIB0000100",
        accountHolderName: "Moffin Escrow",
        isActive: true,
      },
    });
    createdDestIds.push(dest.id);

    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const superAdminToken = jwt.sign(
      { id: superAdminId, role: "super_admin", email: "super_qa@qa_audit.test" },
      env.jwtSecret,
      { expiresIn: "1h" }
    );

    const apiFetch = async (path: string, options: RequestInit & { token?: string } = {}) => {
      const headers = new Headers(options.headers);
      if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
      if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
      const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
      const body = (await res.json()) as { success: boolean; message: string; data?: any };
      return { status: res.status, body };
    };

    const { vendor: vMain, bank: bankMain, token: tokMain } = await createVerifiedApprovedVendor("MAIN");
    await prisma.vendorWallet.update({
      where: { vendorId: vMain.id },
      data: { commissionBalance: 60000, totalCommissionEarned: 60000 },
    });

    // Scenario 1: Vendor with 0 Silver V achievements tries to withdraw
    const s1Elig = await apiFetch("/api/vendors/withdrawals/eligibility", { token: tokMain });
    assert.equal(s1Elig.status, 200);
    assert.equal(s1Elig.body.data.eligibility.silverVAchievementCount, 0);
    assert.equal(s1Elig.body.data.eligibility.isWithdrawalEligible, false);

    const s1Withdraw = await apiFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: tokMain,
      body: JSON.stringify({ amount: 25000, destinationType: "bank", selectedAccountId: bankMain.id }),
    });
    assert.equal(s1Withdraw.status, 403);
    console.log("✓ Scenario 1: 0 Silver V achievements blocked cleanly (403)");

    // Scenario 2: Vendor with 1 Silver V achievement tries to withdraw
    await recordVerifiedMonthlyTopUp(vMain.id, dest.id, 2025, 11, 250000, "S2");
    const s2Elig = await apiFetch("/api/vendors/withdrawals/eligibility", { token: tokMain });
    assert.equal(s2Elig.body.data.eligibility.silverVAchievementCount, 1);
    assert.equal(s2Elig.body.data.eligibility.isWithdrawalEligible, false);
    assert.equal(
      s2Elig.body.data.eligibility.statusMessage,
      "Complete one more Silver V Tier achievement to unlock withdrawals."
    );

    const s2Withdraw = await apiFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: tokMain,
      body: JSON.stringify({ amount: 25000, destinationType: "bank", selectedAccountId: bankMain.id }),
    });
    assert.equal(s2Withdraw.status, 403);
    assert.equal(
      s2Withdraw.body.message,
      "Complete one more Silver V Tier achievement to unlock withdrawals."
    );
    console.log("✓ Scenario 2: 1 Silver V achievement blocked with exact message (403)");

    // Scenario 3 & 9: 2nd Silver V in a DIFFERENT year (2025-11 & 2026-02) unlocks permanently
    await recordVerifiedMonthlyTopUp(vMain.id, dest.id, 2026, 2, 220000, "S3-Y2026");
    const s3Elig = await apiFetch("/api/vendors/withdrawals/eligibility", { token: tokMain });
    assert.equal(s3Elig.body.data.eligibility.silverVAchievementCount, 2);
    assert.equal(s3Elig.body.data.eligibility.isWithdrawalEligible, true);
    assert.ok(s3Elig.body.data.eligibility.withdrawalUnlockedAt);
    assert.equal(s3Elig.body.data.eligibility.achievements.length, 2);
    console.log("✓ Scenarios 3 & 9: Cross-year (2025 & 2026) 2nd Silver V unlocked withdrawal eligibility");

    // Scenario 10: Monthly tier reset closes prior qualifying cycles and starts current month at Bronze V (totalTopUp=0)
    // Eligibility MUST stay permanently unlocked!
    const nowIst = getKolkataDate();
    await prisma.vendorMonthlyTier.updateMany({
      where: {
        vendorId: vMain.id,
        NOT: { year: nowIst.year, month: nowIst.month },
      },
      data: { isClosed: true, closedAt: new Date() },
    });
    await getOrCreateMonthlyRecord(vMain.id, nowIst.year, nowIst.month);
    await recalculateVendorMonthlyTier(vMain.id);

    const s10Progress = await apiFetch("/api/vendors/tier-progress", { token: tokMain });
    assert.equal(s10Progress.status, 200);
    assert.equal(s10Progress.body.data.totalMonthlyTopUp, 0);
    assert.equal(s10Progress.body.data.currentTierName, "Bronze V");
    assert.equal(s10Progress.body.data.silverVAchievementCount, 2);
    assert.equal(s10Progress.body.data.isWithdrawalEligible, true);
    console.log("✓ Scenario 10: Monthly reset to Bronze V retains permanent withdrawal eligibility");

    // Scenario 4 & 5: ₹20,000 and ₹24,999 rejected with exact ₹25,000 error message
    for (const badAmt of [20000, 24999, 0, -500]) {
      const rej = await apiFetch("/api/vendors/withdrawals", {
        method: "POST",
        token: tokMain,
        body: JSON.stringify({ amount: badAmt, destinationType: "bank", selectedAccountId: bankMain.id }),
      });
      assert.equal(rej.status, 400, `Expected 400 for amount ${badAmt}`);
      assert.equal(rej.body.message, "Minimum withdrawal amount is ₹25,000.");
    }
    console.log("✓ Scenarios 4 & 5: ₹20,000 / ₹24,999 / ₹0 / negative amounts rejected cleanly");

    // Scenario 6: Exact ₹25,000 withdrawal accepted cleanly + visible on Super Admin withdrawals & vendors
    const s6Ok = await apiFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: tokMain,
      body: JSON.stringify({ amount: 25000, destinationType: "bank", selectedAccountId: bankMain.id }),
    });
    assert.equal(s6Ok.status, 201, s6Ok.body.message);
    const w25kId = s6Ok.body.data.withdrawal.withdrawalId as string;

    const adminList = await apiFetch(`/api/admin/withdrawals?search=${w25kId}`, {
      token: superAdminToken,
    });
    assert.equal(adminList.status, 200);
    const adminWRow = adminList.body.data.withdrawals[0];
    assert.equal(adminWRow.vendorSilverVAchievementCount, 2);
    assert.equal(adminWRow.vendorIsWithdrawalEligible, true);
    assert.equal(adminWRow.vendorAvailableBalance, 35000); // 60k - 25k pending hold
    assert.equal(adminWRow.vendorCommissionBalance, 60000);
    console.log("✓ Scenario 6: Exact ₹25,000 withdrawal allowed & Super Admin sees full eligibility metadata");

    // Scenario 7: ₹30,000 withdrawal with sufficient balance (₹35,000 available left) accepted + Admin Reject releases hold
    const s7Ok = await apiFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: tokMain,
      body: JSON.stringify({ amount: 30000, destinationType: "bank", selectedAccountId: bankMain.id }),
    });
    assert.equal(s7Ok.status, 201, s7Ok.body.message);
    const w30kId = s7Ok.body.data.withdrawal.withdrawalId as string;

    // Scenario 8: ₹30,000 withdrawal when insufficient available balance (only ₹5,000 left available!) rejected
    const s8Low = await apiFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: tokMain,
      body: JSON.stringify({ amount: 30000, destinationType: "bank", selectedAccountId: bankMain.id }),
    });
    assert.equal(s8Low.status, 400);
    assert.match(s8Low.body.message, /Insufficient available wallet balance/);

    // Check unlocked banner with low available balance (< 25,000 left available)
    const lowElig = await apiFetch("/api/vendors/withdrawals/eligibility", { token: tokMain });
    assert.equal(lowElig.body.data.eligibility.availableWalletBalance, 5000);
    assert.equal(
      lowElig.body.data.eligibility.statusMessage,
      "Your withdrawal eligibility is unlocked. Minimum withdrawal amount is ₹25,000, subject to available wallet balance."
    );

    // Super Admin rejects w30kId cleanly (no wallet balance deduction)
    const adminRej = await apiFetch(`/api/admin/withdrawals/${w30kId}/reject`, {
      method: "POST",
      token: superAdminToken,
      body: JSON.stringify({ rejectionReason: "QA rejection verification" }),
    });
    assert.equal(adminRej.status, 200);
    assert.equal(adminRej.body.data.withdrawal.status, "REJECTED");
    console.log("✓ Scenarios 7 & 8: ₹30k sufficient allowed, Super Admin reject works, ₹30k insufficient rejected");

    // Concurrent race burst test: remaining available balance is ₹35,000 -> two concurrent ₹25k requests -> ONLY ONE succeeds!
    const [raceA, raceB] = await Promise.all([
      apiFetch("/api/vendors/withdrawals", {
        method: "POST",
        token: tokMain,
        body: JSON.stringify({ amount: 25000, destinationType: "bank", selectedAccountId: bankMain.id }),
      }),
      apiFetch("/api/vendors/withdrawals", {
        method: "POST",
        token: tokMain,
        body: JSON.stringify({ amount: 25000, destinationType: "bank", selectedAccountId: bankMain.id }),
      }),
    ]);
    const raceStatuses = [raceA.status, raceB.status].sort();
    assert.deepEqual(raceStatuses, [201, 400], `Expected [201, 400], got ${raceStatuses}`);
    console.log("✓ Concurrency guard: Simultaneous double ₹25k withdrawals against ₹35k balance prevented overdraft");

    // Scenario 11: Duplicate achievement in SAME month + manual commission rate override must NOT double-count or fake unlock
    const { vendor: vDup, token: tokDup } = await createVerifiedApprovedVendor("DUP");
    // Second verified top-up + parallel recalcs in same month 2026-04 -> must count as EXACTLY 1
    await recordVerifiedMonthlyTopUp(vDup.id, dest.id, 2026, 4, 210000, "DUP1");
    await recordVerifiedMonthlyTopUp(vDup.id, dest.id, 2026, 4, 450000, "DUP2"); // Silver IV -> Gold tier upgrade in same month
    await Promise.all([
      recalculateVendorMonthlyTier(vDup.id, { targetYear: 2026, targetMonth: 4 }),
      recalculateVendorMonthlyTier(vDup.id, { targetYear: 2026, targetMonth: 4 }),
      recalculateVendorMonthlyTier(vDup.id, { targetYear: 2026, targetMonth: 4 }),
    ]);

    const dupElig = await apiFetch("/api/vendors/withdrawals/eligibility", { token: tokDup });
    assert.equal(dupElig.body.data.eligibility.silverVAchievementCount, 1);
    assert.equal(dupElig.body.data.eligibility.isWithdrawalEligible, false);

    // Manual commission override to 2.0% on a 0-volume vendor must NOT count as Silver V
    const { vendor: vMan, token: tokMan } = await createVerifiedApprovedVendor("MAN");
    await setManualCommission(vMan.id, { rate: 2.0, reason: "QA Promo Rate" });
    const manElig = await apiFetch("/api/vendors/withdrawals/eligibility", { token: tokMan });
    assert.equal(manElig.body.data.eligibility.silverVAchievementCount, 0);
    assert.equal(manElig.body.data.eligibility.isWithdrawalEligible, false);
    console.log("✓ Scenario 11: Duplicate monthly achievements & manual rate overrides cannot inflate Silver V count");

    // Scenario 12: Frontend bypass & tampering checks
    // 12a: Attempt to tamper with vendor profile payload to overwrite silverVAchievementCount / isWithdrawalEligible
    await apiFetch("/api/vendors/profile", {
      method: "PUT",
      token: tokMan,
      body: JSON.stringify({
        firstName: "QATamperCheck",
        silverVAchievementCount: 99,
        isWithdrawalEligible: true,
      }),
    });
    const manAfterTamper = await prisma.vendor.findUniqueOrThrow({ where: { id: vMan.id } });
    assert.equal(manAfterTamper.silverVAchievementCount, 0);
    assert.equal(manAfterTamper.isWithdrawalEligible, false);

    // 12b: KYC unapproved vendor even with 2 Silver V achievements & ₹50k balance MUST be blocked!
    const { vendor: vNoKyc, bank: bankNoKyc, token: tokNoKyc } = await createVerifiedApprovedVendor("NOKYC");
    await prisma.vendor.update({ where: { id: vNoKyc.id }, data: { verificationStatus: "pending" } });
    await prisma.vendorWallet.update({ where: { vendorId: vNoKyc.id }, data: { commissionBalance: 50000 } });
    await recordVerifiedMonthlyTopUp(vNoKyc.id, dest.id, 2025, 10, 250000, "NK1");
    await recordVerifiedMonthlyTopUp(vNoKyc.id, dest.id, 2026, 1, 250000, "NK2");
    const noKycAttempt = await apiFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: tokNoKyc,
      body: JSON.stringify({ amount: 25000, destinationType: "bank", selectedAccountId: bankNoKyc.id }),
    });
    assert.equal(noKycAttempt.status, 403);

    // 12c: Vendor with KYC approved & 2 Silver V & ₹50k balance but ZERO valid bank accounts MUST be blocked!
    await prisma.vendor.update({ where: { id: vNoKyc.id }, data: { verificationStatus: "approved" } });
    await prisma.vendorBankAccount.deleteMany({ where: { vendorId: vNoKyc.id } });
    const noBankAttempt = await apiFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: tokNoKyc,
      body: JSON.stringify({
        amount: 25000,
        destinationType: "bank",
        isManualDestination: true,
        destinationDetails: {
          bankName: "HDFC Bank",
          accountNumber: "1234567890",
          ifscCode: "HDFC0001234",
          accountHolderName: "No Saved Bank",
        },
      }),
    });
    assert.equal(noBankAttempt.status, 400);

    // 12d: Unauthenticated direct withdrawal POST returns 401
    const unauthAttempt = await apiFetch("/api/vendors/withdrawals", {
      method: "POST",
      body: JSON.stringify({ amount: 25000, destinationType: "bank" }),
    });
    assert.equal(unauthAttempt.status, 401);
    console.log("✓ Scenario 12: Server-side bypass, tampering, unverified KYC/bank, and unauthenticated blocks verified");

    console.log("\nAll 12 Withdrawal Eligibility & Minimum ₹25,000 QA Scenarios passed!");
  } finally {
    if (server && server.listening) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
    if (createdVendorIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actor: { in: [...createdVendorIds, superAdminId] } },
      });
      await prisma.paymentConfirmation.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.topUpRequest.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.vendorWithdrawal.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.walletTransaction.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.vendorWallet.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.tierMovementLog.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.vendorTierAchievement.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.vendorMonthlyTier.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.fcfsQueue.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.vendorBankAccount.deleteMany({ where: { vendorId: { in: createdVendorIds } } });
      await prisma.vendor.deleteMany({ where: { id: { in: createdVendorIds } } });
    }
    if (createdDestIds.length > 0) {
      await prisma.paymentDestination.deleteMany({ where: { id: { in: createdDestIds } } });
    }
    await disconnectDatabase();
  }
};

runWithdrawalEligibilityTests().catch((err) => {
  console.error("Withdrawal Eligibility test suite failed:", err);
  process.exit(1);
});

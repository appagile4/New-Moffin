import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { disconnectDatabase, prisma } from "../src/config/database.js";
import { env } from "../src/config/env.js";
import { processDueScheduledBroadcasts } from "../src/services/broadcastNotification.service.js";
import {
  enqueueOutboxNotifications,
  flushNotificationOutboxByKeys,
  setExpoTransportForTests,
} from "../src/services/pushNotification.service.js";
import { seedDefaultTiers } from "../src/services/tier.service.js";
import { recalculateVendorMonthlyTier } from "../src/services/tierCalculation.service.js";
import { creditWallet, debitWallet } from "../src/services/wallet.service.js";
import {
  destroyCloudinaryAsset,
  extractCloudinaryPublicId,
} from "../src/utils/cloudinaryUpload.js";

const SAMPLE_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

interface CapturedExpoSend {
  to: string;
  title?: string;
  body: string;
  channelId?: string;
  priority?: string;
  mutableContent?: boolean;
  richContent?: { image?: string };
  badge?: number;
  data?: Record<string, unknown>;
}

const waitForCondition = async (
  predicate: () => Promise<boolean>,
  label: string,
  timeoutMs = 15_000
) => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, 60));
  }
  throw new Error(`Timed out waiting for: ${label}`);
};

const runCompleteNotificationQaSuite = async () => {
  let server: Server | null = null;
  const createdVendorIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdAdminIds: string[] = [];
  const createdDestIds: string[] = [];
  const createdBroadcastIds: string[] = [];
  const createdOutboxKeys: string[] = [];
  const uploadedPublicIds: string[] = [];

  const trackCloudinaryUrl = (url?: string | null) => {
    if (!url) return;
    const pid = extractCloudinaryPublicId(url);
    if (pid) uploadedPublicIds.push(pid);
  };

  // Controlled simulated Expo push & receipt transport
  const capturedSends: CapturedExpoSend[] = [];
  const deadTokenSet = new Set<string>();
  const failSendTokenSet = new Set<string>();
  const ticketToTokenMap = new Map<string, string>();
  const receiptOverrideMap = new Map<string, "ok" | "error">();

  setExpoTransportForTests(async (url, payload) => {
    if (url.includes("/push/send")) {
      const messages = Array.isArray(payload)
        ? (payload as CapturedExpoSend[])
        : [payload as CapturedExpoSend];
      return {
        data: messages.map((msg) => {
          capturedSends.push(msg);
          if (deadTokenSet.has(msg.to)) {
            return {
              status: "error",
              message: "Device not registered",
              details: { error: "DeviceNotRegistered" },
            };
          }
          if (failSendTokenSet.has(msg.to)) {
            return {
              status: "error",
              message: "Simulated transient push send failure",
              details: { error: "MessageRateExceeded" },
            };
          }
          const ticketId = `ticket-${crypto.randomUUID()}`;
          ticketToTokenMap.set(ticketId, msg.to);
          return { status: "ok", id: ticketId };
        }),
      };
    }

    if (url.includes("/push/getReceipts")) {
      const ids =
        payload && typeof payload === "object" && "ids" in payload
          ? ((payload as { ids: string[] }).ids ?? [])
          : [];
      const data: Record<string, unknown> = {};
      for (const id of ids) {
        const override = receiptOverrideMap.get(id);
        if (override === "error") {
          data[id] = {
            status: "error",
            message: "Receipt DeviceNotRegistered",
            details: { error: "DeviceNotRegistered" },
          };
        } else {
          data[id] = { status: "ok" };
        }
      }
      return { data };
    }

    throw new Error(`Unexpected Expo endpoint called in test: ${url}`);
  });

  try {
    await seedDefaultTiers();

    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const jsonFetch = async (
      path: string,
      opts: RequestInit & { token?: string } = {}
    ) => {
      const headers: Record<string, string> = {
        ...(opts.body && !(opts.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
        ...(opts.headers as Record<string, string> | undefined),
      };
      const res = await fetch(`${baseUrl}${path}`, { ...opts, headers });
      const text = await res.text();
      let body: any = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = { raw: text };
      }
      return { status: res.status, body };
    };

    const ts = Date.now();
    const passHash = await bcrypt.hash("QaPass@1234", 10);

    // Provision real DB SuperAdmin & Regular Staff Admin
    const superAdmin = await prisma.adminAccount.create({
      data: {
        name: "QA SuperAdmin",
        email: `qa_notif_super_${ts}@qa_audit.test`,
        passwordHash: passHash,
        role: "super_admin",
        isActive: true,
      },
    });
    createdAdminIds.push(superAdmin.id);

    const staffAdmin = await prisma.adminAccount.create({
      data: {
        name: "QA Staff Admin",
        email: `qa_notif_staff_${ts}@qa_audit.test`,
        passwordHash: passHash,
        role: "admin",
        isActive: true,
      },
    });
    createdAdminIds.push(staffAdmin.id);

    const superToken = jwt.sign(
      { id: superAdmin.id, role: "super_admin", email: superAdmin.email },
      env.jwtSecret,
      { expiresIn: "2h" }
    );
    const staffToken = jwt.sign(
      { id: staffAdmin.id, role: "admin", email: staffAdmin.email },
      env.jwtSecret,
      { expiresIn: "2h" }
    );

    const createTestVendor = async (tag: string, verified = false) => {
      const v = await prisma.vendor.create({
        data: {
          firstName: "QA",
          lastName: `Vendor${tag}`,
          email: `qa_notif_v_${tag}_${ts}@qa_audit.test`,
          passwordHash: passHash,
          mobileNumber: `+9197${String(Math.floor(10000000 + Math.random() * 89999999))}`,
          verificationStatus: verified ? "approved" : "pending",
          isActive: true,
          isEmailVerified: true,
        },
      });
      createdVendorIds.push(v.id);
      const token = jwt.sign(
        { id: v.id, role: "vendor", email: v.email, firstName: v.firstName, lastName: v.lastName },
        env.jwtSecret,
        { expiresIn: "2h" }
      );
      return { vendor: v, token };
    };

    const createTestClient = async (tag: string, initialBalance = 0) => {
      const c = await prisma.clientAccount.create({
        data: {
          firstName: "QA",
          lastName: `Client${tag}`,
          email: `qa_notif_c_${tag}_${ts}@qa_audit.test`,
          mobile: `+9195${String(Math.floor(10000000 + Math.random() * 89999999))}`,
          status: "active",
          isActive: true,
          isBlocked: false,
          balance: initialBalance,
        },
      });
      createdClientIds.push(c.id);
      const token = jwt.sign(
        { id: c.id, role: "client", email: c.email },
        env.jwtSecret,
        { expiresIn: "2h" }
      );
      return { client: c, token };
    };

    const { vendor: v1, token: v1Token } = await createTestVendor("V1", false);
    const { vendor: v2, token: v2Token } = await createTestVendor("V2", true);
    const { client: c1, token: c1Token } = await createTestClient("C1", 0);

    // Provision bank & wallet on v1 -> test Payment Method Updated triggers too
    const bankAddRes = await jsonFetch("/api/vendors/bank-accounts", {
      method: "POST",
      token: v1Token,
      body: JSON.stringify({
        accountNumber: `40005000${String(ts).slice(-4)}`,
        ifscCode: "HDFC0001234",
        bankName: "HDFC Bank",
        accountHolderName: "QA VendorV1",
        branchName: "MG Road",
      }),
    });
    assert.equal(bankAddRes.status, 201);
    const bank1Id = bankAddRes.body.data.bankAccount.id as string;

    const walletAddRes = await jsonFetch("/api/vendors/wallets", {
      method: "POST",
      token: v1Token,
      body: JSON.stringify({
        walletName: "PhonePe UPI",
        walletId: `v1_${ts}@ybl`,
      }),
    });
    assert.equal(walletAddRes.status, 201);

    // Check v1 received "Payment Method Updated"
    await waitForCondition(async () => {
      const cnt = await prisma.userNotification.count({
        where: { vendorId: v1.id, title: "Payment Method Updated" },
      });
      return cnt >= 2;
    }, "Vendor Payment Method Updated notifications");

    // Admin approves v1 KYC -> "Account Approved"
    const approveV1Res = await jsonFetch(`/api/admin/vendors/${v1.id}/approve`, {
      method: "PATCH",
      token: superToken,
    });
    assert.equal(approveV1Res.status, 200);
    await waitForCondition(
      async () =>
        (await prisma.userNotification.count({
          where: { vendorId: v1.id, type: "vendor_kyc_approved" },
        })) === 1,
      "Vendor KYC approved notification"
    );

    // Test V1 suspend -> activate -> notifications ("Account Suspended" / "Account Activated")
    const suspV1 = await jsonFetch(`/api/admin/vendors/${v1.id}/deactivate`, {
      method: "PATCH",
      token: superToken,
    });
    assert.equal(suspV1.status, 200);
    const actV1 = await jsonFetch(`/api/admin/vendors/${v1.id}/activate`, {
      method: "PATCH",
      token: superToken,
    });
    assert.equal(actV1.status, 200);

    // Test Client suspend -> activate -> notifications
    const suspC1 = await jsonFetch(`/api/admin/clients/${c1.id}/status`, {
      method: "PATCH",
      token: superToken,
      body: JSON.stringify({ status: "inactive", reason: "Compliance check" }),
    });
    assert.equal(suspC1.status, 200);
    const actC1 = await jsonFetch(`/api/admin/clients/${c1.id}/status`, {
      method: "PATCH",
      token: superToken,
      body: JSON.stringify({ status: "active" }),
    });
    assert.equal(actC1.status, 200);

    await waitForCondition(async () => {
      const [vSusp, vAct, cSusp, cAct] = await Promise.all([
        prisma.userNotification.count({ where: { vendorId: v1.id, title: "Account Suspended" } }),
        prisma.userNotification.count({ where: { vendorId: v1.id, title: "Account Activated" } }),
        prisma.userNotification.count({ where: { clientId: c1.id, title: "Account Suspended" } }),
        prisma.userNotification.count({ where: { clientId: c1.id, title: "Account Activated" } }),
      ]);
      return vSusp === 1 && vAct === 1 && cSusp === 1 && cAct === 1;
    }, "Account suspend/activate notifications for vendor and client");

    // -----------------------------------------------------------------------
    // TEST 15: Multi-Device Registration (Android + iOS) for v1 + C1 Android
    // -----------------------------------------------------------------------
    const v1AndroidToken = `ExponentPushToken[qa-v1-android-${ts}]`;
    const v1IosToken = `ExponentPushToken[qa-v1-ios-${ts}]`;
    const c1AndroidToken = `ExponentPushToken[qa-c1-android-${ts}]`;
    const v2DeadToken = `ExponentPushToken[qa-v2-dead-${ts}]`;
    deadTokenSet.add(v2DeadToken);

    const regCalls = await Promise.all([
      jsonFetch("/api/notifications/register-token", {
        method: "POST",
        token: v1Token,
        body: JSON.stringify({
          expoPushToken: v1AndroidToken,
          platform: "android",
          deviceId: `and-${ts}`,
          deviceName: "Pixel 9 QA",
          appVersion: "1.0.0",
        }),
      }),
      jsonFetch("/api/notifications/register-token", {
        method: "POST",
        token: v1Token,
        body: JSON.stringify({
          expoPushToken: v1IosToken,
          platform: "ios",
          deviceId: `ios-${ts}`,
          deviceName: "iPhone 16 QA",
          appVersion: "1.0.0",
        }),
      }),
      jsonFetch("/api/notifications/register-token", {
        method: "POST",
        token: c1Token,
        body: JSON.stringify({
          expoPushToken: c1AndroidToken,
          platform: "android",
          deviceId: `cand-${ts}`,
          deviceName: "Client Android QA",
        }),
      }),
      jsonFetch("/api/notifications/register-token", {
        method: "POST",
        token: v2Token,
        body: JSON.stringify({
          expoPushToken: v2DeadToken,
          platform: "android",
          deviceId: `v2dead-${ts}`,
        }),
      }),
    ]);
    for (const r of regCalls) assert.equal(r.status, 200);
    console.log("✓ Scenarios 15a & Account Triggers: Multi-device tokens + account/payment method triggers verified");

    // Create company payment destination
    const destRes = await jsonFetch("/api/admin/payment-destinations", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        type: "bank",
        name: `QA Escrow ${ts}`,
        bankName: "SBI Escrow",
        accountNumber: `99112233${String(ts).slice(-4)}`,
        ifscCode: "SBIN0001234",
        accountHolderName: "Moffin Test Escrow",
        branchName: "Fort",
        countryIso: "IN",
      }),
    });
    assert.equal(destRes.status, 201);
    const destId = destRes.body.data.destination.id as string;
    createdDestIds.push(destId);

    // -----------------------------------------------------------------------
    // TEST 1 & 2: Top-Up Approved ("Wallet Top-up Successful") + Top-Up Rejected
    // -----------------------------------------------------------------------
    const topUpAmount = 250000;
    const top1 = await jsonFetch("/api/vendors/topups", {
      method: "POST",
      token: v1Token,
      body: JSON.stringify({
        requestedAmount: topUpAmount,
        preferredPaymentMethod: "bank",
        requestedDestinationIds: [destId],
        selectedBankAccountIds: [bank1Id],
      }),
    });
    assert.equal(top1.status, 201);
    const topUpUuid1 = top1.body.data.topUpRequestId as string;

    const respTop1 = await jsonFetch(`/api/admin/topups/${topUpUuid1}/respond`, {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        selectedDestinationIds: [destId],
        approvedAmount: topUpAmount,
        adminMessage: "Transfer to SBI Escrow",
      }),
    });
    assert.equal(respTop1.status, 200);

    const proof1 = new FormData();
    proof1.append("amountPaid", String(topUpAmount));
    proof1.append("paymentDestinationId", destId);
    proof1.append("paymentMethod", "bank");
    proof1.append("transactionId", `QATOP1-${ts}`);
    proof1.append(
      "paymentProof",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "top1.png"
    );
    const conf1 = await jsonFetch(`/api/vendors/topups/${topUpUuid1}/confirm-payment`, {
      method: "POST",
      token: v1Token,
      body: proof1,
    });
    assert.equal(conf1.status, 201);
    const conf1Id = conf1.body.data.id as string;
    trackCloudinaryUrl(conf1.body.data.paymentProof);

    const approveConf1 = await jsonFetch(
      `/api/admin/payment-confirmations/${conf1Id}/approve`,
      { method: "POST", token: superToken }
    );
    assert.equal(approveConf1.status, 200);

    await waitForCondition(
      async () =>
        (await prisma.userNotification.count({
          where: { vendorId: v1.id, title: "Wallet Top-up Successful" },
        })) >= 1 &&
        capturedSends.some(
          (m) => m.to === v1AndroidToken && m.title === "Wallet Top-up Successful"
        ) &&
        capturedSends.some(
          (m) => m.to === v1IosToken && m.title === "Wallet Top-up Successful"
        ),
      "Wallet Top-up Successful notification and dual-platform push"
    );

    const topUpApprovedNotif = await prisma.userNotification.findFirst({
      where: { vendorId: v1.id, title: "Wallet Top-up Successful" },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(topUpApprovedNotif, "Wallet Top-up Successful notification must exist");
    assert.match(topUpApprovedNotif.body, /2,50,000/);

    // Top-Up Rejection
    const top2 = await jsonFetch("/api/vendors/topups", {
      method: "POST",
      token: v1Token,
      body: JSON.stringify({
        requestedAmount: 50000,
        preferredPaymentMethod: "bank",
        requestedDestinationIds: [destId],
      }),
    });
    assert.equal(top2.status, 201);
    const topUpUuid2 = top2.body.data.topUpRequestId as string;
    await jsonFetch(`/api/admin/topups/${topUpUuid2}/respond`, {
      method: "POST",
      token: superToken,
      body: JSON.stringify({ selectedDestinationIds: [destId], approvedAmount: 50000 }),
    });
    const proof2 = new FormData();
    proof2.append("amountPaid", "50000");
    proof2.append("paymentDestinationId", destId);
    proof2.append("paymentMethod", "bank");
    proof2.append("transactionId", `QATOP2-${ts}`);
    proof2.append(
      "paymentProof",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "top2.png"
    );
    const conf2 = await jsonFetch(`/api/vendors/topups/${topUpUuid2}/confirm-payment`, {
      method: "POST",
      token: v1Token,
      body: proof2,
    });
    assert.equal(conf2.status, 201);
    const conf2Id = conf2.body.data.id as string;
    trackCloudinaryUrl(conf2.body.data.paymentProof);

    const topRejectReason = "UTR does not match bank statement";
    const rejectConf2 = await jsonFetch(
      `/api/admin/payment-confirmations/${conf2Id}/reject`,
      {
        method: "POST",
        token: superToken,
        body: JSON.stringify({ rejectionReason: topRejectReason }),
      }
    );
    assert.equal(rejectConf2.status, 200);
    await waitForCondition(async () => {
      const found = await prisma.userNotification.findFirst({
        where: { vendorId: v1.id, title: "Top-Up Payment Rejected" },
      });
      return Boolean(found && found.body.includes(topRejectReason));
    }, "Top-Up Payment Rejected notification");
    console.log("✓ Scenarios 1 & 2: Top-up approved & top-up rejected notifications verified");

    // -----------------------------------------------------------------------
    // TEST 3 & 4: Wallet Credit ("Amount Credited") & Debit ("Amount Debited")
    // Also tests FCFS allocation debit + incoming client payment commission credit
    // -----------------------------------------------------------------------
    await creditWallet({
      vendorId: v1.id,
      amount: 15000,
      transactionType: "ADJUSTMENT",
      referenceType: "ManualAdjustment",
      referenceId: `QA-BONUS-${ts}`,
      description: `Manual QA bonus ${ts}`,
      skipTierRecalc: true,
    });
    await debitWallet({
      vendorId: v1.id,
      amount: 5000,
      transactionType: "ADJUSTMENT",
      referenceType: "ManualAdjustment",
      referenceId: `QA-DEBIT-${ts}`,
      description: `Manual QA debit ${ts}`,
    });

    await waitForCondition(async () => {
      const [cCount, dCount] = await Promise.all([
        prisma.userNotification.count({
          where: {
            vendorId: v1.id,
            title: "Amount Credited",
            body: { contains: "15,000" },
          },
        }),
        prisma.userNotification.count({
          where: {
            vendorId: v1.id,
            title: "Amount Debited",
            body: { contains: "5,000" },
          },
        }),
      ]);
      return cCount >= 1 && dCount >= 1;
    }, "Direct wallet credit & debit notifications");

    const creditNotif = await prisma.userNotification.findFirst({
      where: {
        vendorId: v1.id,
        title: "Amount Credited",
        body: { contains: "15,000" },
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(creditNotif, "Amount Credited notification must exist");
    assert.match(creditNotif.body, /15,000/);
    assert.match(creditNotif.body, /2,65,000/);

    const debitNotif = await prisma.userNotification.findFirst({
      where: {
        vendorId: v1.id,
        title: "Amount Debited",
        body: { contains: "5,000" },
      },
      orderBy: { createdAt: "desc" },
    });
    assert.ok(debitNotif, "Amount Debited notification must exist");
    assert.match(debitNotif.body, /5,000/);
    assert.match(debitNotif.body, /2,60,000/);
    assert.match(debitNotif.body, /Ref:/);

    // Put v1 at priority 1 & run FCFS allocation -> Client Payment Submit -> Vendor Approve
    await jsonFetch("/api/admin/fcfs/reorder", {
      method: "PATCH",
      token: superToken,
      body: JSON.stringify({ vendorId: v1.id, newPriorityPosition: 1 }),
    });
    const allocRes = await jsonFetch("/api/client/transactions/allocate", {
      method: "POST",
      token: c1Token,
      body: JSON.stringify({
        clientId: c1.id,
        requestedAmount: 100000,
        paymentMethod: "wallet",
        clientReference: `QACREF-${ts}`,
      }),
    });
    assert.equal(allocRes.status, 200);
    const allocTxId = allocRes.body.data.transaction.transactionId as string;

    await waitForCondition(
      async () =>
        (await prisma.userNotification.count({
          where: {
            vendorId: v1.id,
            title: "Amount Debited",
            body: { contains: allocTxId },
          },
        })) >= 1,
      "FCFS allocation Amount Debited notification"
    );

    const clientSubmitRes = await jsonFetch("/api/client/payments/submit", {
      method: "POST",
      token: c1Token,
      body: JSON.stringify({
        clientId: c1.id,
        paymentRequestId: allocTxId,
        amount: 100000,
        paymentMethod: "wallet",
        transactionId: `QACUTR-${ts}`,
        walletId: `v1_${ts}@ybl`,
      }),
    });
    assert.equal(clientSubmitRes.status, 200);

    const approveClientPayRes = await jsonFetch(
      `/api/vendors/payment/${allocTxId}/approve`,
      { method: "POST", token: v1Token }
    );
    assert.equal(approveClientPayRes.status, 200);

    await waitForCondition(
      async () =>
        (await prisma.userNotification.count({
          where: { clientId: c1.id, title: "Amount Credited" },
        })) >= 1,
      "Client Amount Credited notification"
    );
    console.log("✓ Scenarios 3 & 4: Wallet credits & debits (direct + FCFS + settlement) verified");

    // -----------------------------------------------------------------------
    // TEST 5 & 6: Super Admin Withdrawal Eligibility, Tier Upgrade/Downgrade,
    // Vendor Withdrawal Lifecycle (Submit -> Approve + Processing -> Completed + Debited,
    // Reject, Fail) + Client Withdrawal Lifecycle
    // -----------------------------------------------------------------------
    // Check tier upgrade occurred from ₹2,50,000 topup earlier!
    await waitForCondition(
      async () =>
        (await prisma.userNotification.count({
          where: { vendorId: v1.id, title: { startsWith: "Tier Upgraded:" } },
        })) >= 1,
      "Tier Upgraded notification"
    );

    // Simulate tier downgrade in next month / recalculated zeroed month
    const higherTier = await prisma.vendorTier.findFirst({
      where: { orderPriority: { gt: 1 }, isActive: true },
      orderBy: { orderPriority: "desc" },
    });
    assert.ok(higherTier, "Seeded higher tier must exist");
    const nextMonth = new Date(Date.UTC(2030, 0, 15));
    const targetYear = nextMonth.getUTCFullYear();
    const targetMonth = nextMonth.getUTCMonth() + 1;
    await prisma.vendorMonthlyTier.create({
      data: {
        vendorId: v1.id,
        year: targetYear,
        month: targetMonth,
        monthLabel: `Jan ${targetYear}`,
        totalTopUp: 0,
        currentTierId: higherTier.id,
        currentTierName: higherTier.name,
        currentTierDisplayName: higherTier.displayName,
        effectiveCommissionRate: higherTier.commissionRate,
        commissionMode: "AUTO",
      },
    });
    await recalculateVendorMonthlyTier(v1.id, {
      targetYear,
      targetMonth,
    });
    await waitForCondition(
      async () =>
        (await prisma.userNotification.count({
          where: { vendorId: v1.id, title: { startsWith: "Tier Downgraded:" } },
        })) >= 1,
      "Tier Downgraded notification"
    );

    // Super Admin disables then enables withdrawal eligibility
    const eligDisable = await jsonFetch(
      `/api/admin/vendors/${v1.id}/withdrawal-eligibility`,
      {
        method: "PATCH",
        token: superToken,
        body: JSON.stringify({
          isWithdrawalEligible: false,
          reason: "Audit review",
        }),
      }
    );
    assert.equal(eligDisable.status, 200);

    const eligEnable = await jsonFetch(
      `/api/admin/vendors/${v1.id}/withdrawal-eligibility`,
      {
        method: "PATCH",
        token: superToken,
        body: JSON.stringify({
          isWithdrawalEligible: true,
          reason: "Super Admin manual unlock",
        }),
      }
    );
    assert.equal(eligEnable.status, 200);

    await waitForCondition(async () => {
      const [dis, en] = await Promise.all([
        prisma.userNotification.count({
          where: { vendorId: v1.id, title: "Withdrawal Eligibility Disabled" },
        }),
        prisma.userNotification.count({
          where: { vendorId: v1.id, title: "Withdrawal Eligibility Enabled" },
        }),
      ]);
      return dis >= 1 && en >= 1;
    }, "Withdrawal eligibility toggle notifications");

    // Seed sufficient commissionBalance for 3 withdrawals (Complete, Reject, Fail)
    await prisma.vendorWallet.update({
      where: { vendorId: v1.id },
      data: { commissionBalance: 120000, balance: 110000 },
    });

    // 5a) Full happy path withdrawal: Submit -> Admin Approve (Processing, NOT Completed!) -> Vendor Complete
    const w1Res = await jsonFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: v1Token,
      body: JSON.stringify({
        amount: 30000,
        destinationType: "bank",
        selectedAccountId: bank1Id,
      }),
    });
    assert.equal(w1Res.status, 201);
    const w1Id = w1Res.body.data.withdrawal.withdrawalId as string;

    await waitForCondition(
      async () =>
        (await prisma.userNotification.count({
          where: {
            vendorId: v1.id,
            title: "Withdrawal Request Submitted",
            body: { contains: w1Id },
          },
        })) >= 1,
      "Withdrawal Request Submitted notification"
    );

    const payForm1 = new FormData();
    payForm1.append("transactionId", `QAWUTR1-${ts}`);
    payForm1.append("adminNotes", "Dispatched via NEFT");
    const sendPay1 = await jsonFetch(`/api/admin/withdrawals/${w1Id}/send-payment`, {
      method: "POST",
      token: superToken,
      body: payForm1,
    });
    assert.equal(sendPay1.status, 200);

    await waitForCondition(async () => {
      const [appCnt, procCnt] = await Promise.all([
        prisma.userNotification.count({
          where: {
            vendorId: v1.id,
            title: "Withdrawal Approved",
            body: { contains: "approved by the admin" },
          },
        }),
        prisma.userNotification.count({
          where: {
            vendorId: v1.id,
            title: "Withdrawal Processing",
            body: { contains: w1Id },
          },
        }),
      ]);
      return appCnt >= 1 && procCnt >= 1;
    }, "Withdrawal Approved & Processing notifications");

    const prematureCompleted = await prisma.userNotification.findFirst({
      where: {
        vendorId: v1.id,
        title: "Withdrawal Completed",
        body: { contains: w1Id },
      },
    });
    assert.equal(
      prematureCompleted,
      null,
      "MUST NOT emit Withdrawal Completed before vendor confirms receipt!"
    );

    const completeW1 = await jsonFetch(`/api/vendors/withdrawals/${w1Id}/approve`, {
      method: "POST",
      token: v1Token,
    });
    assert.equal(completeW1.status, 200);

    await waitForCondition(async () => {
      const [compCnt, debCnt] = await Promise.all([
        prisma.userNotification.count({
          where: {
            vendorId: v1.id,
            title: "Withdrawal Completed",
            body: { contains: w1Id },
          },
        }),
        prisma.userNotification.count({
          where: {
            vendorId: v1.id,
            title: "Amount Debited",
            body: { contains: w1Id },
          },
        }),
      ]);
      return compCnt >= 1 && debCnt >= 1;
    }, "Withdrawal Completed & Amount Debited notifications");

    // 6a) Withdrawal Rejected with exact reason
    const w2Res = await jsonFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: v1Token,
      body: JSON.stringify({
        amount: 25000,
        destinationType: "bank",
        selectedAccountId: bank1Id,
      }),
    });
    assert.equal(w2Res.status, 201);
    const w2Id = w2Res.body.data.withdrawal.withdrawalId as string;

    const wRejectReason = "Beneficiary IFSC verification failed";
    const rejW2 = await jsonFetch(`/api/admin/withdrawals/${w2Id}/reject`, {
      method: "POST",
      token: superToken,
      body: JSON.stringify({ rejectionReason: wRejectReason }),
    });
    assert.equal(rejW2.status, 200);
    await waitForCondition(async () => {
      const f = await prisma.userNotification.findFirst({
        where: { vendorId: v1.id, title: "Withdrawal Request Rejected" },
      });
      return Boolean(f && f.body.includes(wRejectReason));
    }, "Withdrawal Request Rejected notification with reason");

    // 6b) Withdrawal Failed (vendor rejects after admin sent payment)
    const w3Res = await jsonFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: v1Token,
      body: JSON.stringify({
        amount: 26000,
        destinationType: "bank",
        selectedAccountId: bank1Id,
      }),
    });
    assert.equal(w3Res.status, 201);
    const w3Id = w3Res.body.data.withdrawal.withdrawalId as string;
    const payForm3 = new FormData();
    payForm3.append("transactionId", `QAWUTR3-${ts}`);
    await jsonFetch(`/api/admin/withdrawals/${w3Id}/send-payment`, {
      method: "POST",
      token: superToken,
      body: payForm3,
    });
    const failW3 = await jsonFetch(`/api/vendors/withdrawals/${w3Id}/reject`, {
      method: "POST",
      token: v1Token,
      body: JSON.stringify({ rejectionReason: "Bank reversed NEFT credit" }),
    });
    assert.equal(failW3.status, 200);
    await waitForCondition(
      async () =>
        (await prisma.userNotification.count({
          where: {
            vendorId: v1.id,
            title: "Withdrawal Failed",
            body: { contains: "Bank reversed NEFT credit" },
          },
        })) === 1,
      "Withdrawal Failed notification"
    );

    // Client Withdrawal Lifecycle (Submit -> Approved + Processing -> Completed)
    const cwRes = await jsonFetch("/api/client/withdrawals", {
      method: "POST",
      token: c1Token,
      body: JSON.stringify({
        amount: 30000,
        destinationType: "bank",
        destinationDetails: {
          bankName: "ICICI Bank",
          accountNumber: "554433221100",
          ifscCode: "ICIC0001234",
          accountHolderName: "QA ClientC1",
          branchName: "Bandra",
        },
      }),
    });
    assert.equal(cwRes.status, 201);
    const cwId = cwRes.body.data.withdrawal.withdrawalId as string;

    const cPayForm = new FormData();
    cPayForm.append("transactionId", `QACWUTR-${ts}`);
    const sendCw = await jsonFetch(
      `/api/admin/client-withdrawals/${cwId}/send-payment`,
      { method: "POST", token: superToken, body: cPayForm }
    );
    assert.equal(sendCw.status, 200);

    const approveCw = await jsonFetch(`/api/client/withdrawals/${cwId}/approve`, {
      method: "POST",
      token: c1Token,
    });
    assert.equal(approveCw.status, 200);

    await waitForCondition(async () => {
      const [cwSub, cwApp, cwProc, cwComp, cwDeb] = await Promise.all([
        prisma.userNotification.count({
          where: { clientId: c1.id, title: "Withdrawal Request Submitted" },
        }),
        prisma.userNotification.count({
          where: { clientId: c1.id, title: "Withdrawal Approved" },
        }),
        prisma.userNotification.count({
          where: { clientId: c1.id, title: "Withdrawal Processing" },
        }),
        prisma.userNotification.count({
          where: { clientId: c1.id, title: "Withdrawal Completed" },
        }),
        prisma.userNotification.count({
          where: { clientId: c1.id, title: "Amount Debited", body: { contains: cwId } },
        }),
      ]);
      return cwSub === 1 && cwApp === 1 && cwProc === 1 && cwComp === 1 && cwDeb === 1;
    }, "Client withdrawal lifecycle notifications (Submitted, Approved, Processing, Completed, Debited)");
    console.log("✓ Scenarios 5 & 6: Full vendor & client withdrawal lifecycle + tier & eligibility notifications verified");

    const v1TokensBeforeBroadcast = await prisma.pushDeviceToken.findMany({
      where: { vendorId: v1.id },
      select: { id: true, expoPushToken: true, platform: true, isActive: true, lastError: true },
    });
    assert.equal(
      v1TokensBeforeBroadcast.filter((t) => t.isActive).length,
      2,
      `Expected v1 to still have 2 active tokens before Scenario 7, found: ${JSON.stringify(v1TokensBeforeBroadcast)}`
    );

    // -----------------------------------------------------------------------
    // TEST 7, 8, 9, 10, 15b, 16: Super Admin Broadcasts + Delivery Logs + Receipts
    // -----------------------------------------------------------------------
    // 7. Broadcast to ALL Vendors (with rich image + high priority)
    const bVendorsRes = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Vendor Broadcast ${ts}`,
        message: "All vendors settlement notice.",
        imageUrl: "https://cdn.example.com/banner.png",
        broadcastType: "IMPORTANT_UPDATE",
        audienceType: "ALL_VENDORS",
        priority: "high",
        deepLinkScreen: "/(vendor)/statement",
        sendNow: true,
        processSynchronously: true,
      }),
    });
    assert.equal(bVendorsRes.status, 202);
    const bVendorsId = bVendorsRes.body.data.broadcast.id as string;
    createdBroadcastIds.push(bVendorsId);

    const v1GotBroadcast = await prisma.userNotification.findFirst({
      where: { vendorId: v1.id, broadcastId: bVendorsId },
    });
    const c1GotVendorBroadcast = await prisma.userNotification.findFirst({
      where: { clientId: c1.id, broadcastId: bVendorsId },
    });
    assert.ok(v1GotBroadcast, "Vendor must receive ALL_VENDORS broadcast");
    assert.equal(c1GotVendorBroadcast, null, "Client must NOT receive ALL_VENDORS broadcast");

    // Assert rich image + channel + ios mutableContent on Expo payload
    const bVendorsLogs = await prisma.notificationDeliveryLog.findMany({
      where: { broadcastId: bVendorsId },
    });
    const androidRich = capturedSends.find(
      (s) => s.to === v1AndroidToken && s.data?.broadcastId === bVendorsId
    );
    const iosRich = capturedSends.find(
      (s) => s.to === v1IosToken && s.data?.broadcastId === bVendorsId
    );
    assert.ok(
      androidRich,
      `Missing androidRich for ${v1AndroidToken}. bVendorsLogs=${JSON.stringify(bVendorsLogs)}, broadcast=${JSON.stringify(bVendorsRes.body.data.broadcast)}`
    );
    assert.ok(
      iosRich,
      `Missing iosRich for ${v1IosToken}. bVendorsLogs=${JSON.stringify(bVendorsLogs)}`
    );
    assert.equal(
      androidRich.richContent?.image,
      "https://cdn.example.com/banner.png",
      "Android broadcast push must carry richContent.image"
    );
    assert.equal(
      iosRich.mutableContent,
      true,
      "iOS broadcast push must carry mutableContent=true"
    );
    assert.equal(androidRich.priority, "high", "Priority should be high");

    // 8. Broadcast to ALL Clients
    const bClientsRes = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Client Broadcast ${ts}`,
        message: "All clients maintenance notice.",
        broadcastType: "MAINTENANCE_ALERT",
        audienceType: "ALL_CLIENTS",
        sendNow: true,
        processSynchronously: true,
      }),
    });
    assert.equal(bClientsRes.status, 202);
    const bClientsId = bClientsRes.body.data.broadcast.id as string;
    createdBroadcastIds.push(bClientsId);
    const c1GotBroadcast = await prisma.userNotification.findFirst({
      where: { clientId: c1.id, broadcastId: bClientsId },
    });
    assert.ok(c1GotBroadcast, "Client must receive ALL_CLIENTS broadcast");

    // 9. Broadcast to 1 Specific Vendor (via legacy /api/notifications/broadcast endpoint too!)
    const bSingleRes = await jsonFetch("/api/notifications/broadcast", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Single Vendor ${ts}`,
        message: "Targeted single vendor alert.",
        broadcastType: "SYSTEM_NOTIFICATION",
        audienceType: "SPECIFIC_VENDOR",
        targetVendorIds: [v1.id],
        sendNow: true,
        processSynchronously: true,
      }),
    });
    assert.equal(bSingleRes.status, 202);
    const bSingleId = bSingleRes.body.data.broadcast.id as string;
    createdBroadcastIds.push(bSingleId);
    assert.equal(
      await prisma.userNotification.count({ where: { broadcastId: bSingleId } }),
      1
    );

    // 10. Broadcast to Multiple Selected Users (1 Vendor + 1 Client)
    const bMultiRes = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Multi Target ${ts}`,
        message: "Targeted mixed vendor + client message.",
        broadcastType: "PROMOTIONAL_NOTIFICATION",
        audienceType: "MULTIPLE_USERS",
        targetVendorIds: [v1.id],
        targetClientIds: [c1.id],
        sendNow: true,
        processSynchronously: true,
      }),
    });
    assert.equal(bMultiRes.status, 202);
    const bMultiId = bMultiRes.body.data.broadcast.id as string;
    createdBroadcastIds.push(bMultiId);
    assert.equal(
      await prisma.userNotification.count({ where: { broadcastId: bMultiId } }),
      2
    );

    // Filtered broadcast by vendor tier/KYC/eligibility
    const bFilterRes = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Filtered Vendors ${ts}`,
        message: "Eligible vendor alert",
        broadcastType: "WALLET_INFORMATION",
        audienceType: "FILTERED_USERS",
        audienceFilters: {
          targetRole: "vendor",
          verificationStatus: "approved",
          isWithdrawalEligible: true,
        },
        sendNow: true,
        processSynchronously: true,
      }),
    });
    assert.equal(bFilterRes.status, 202);
    const bFilterId = bFilterRes.body.data.broadcast.id as string;
    createdBroadcastIds.push(bFilterId);
    assert.ok(
      await prisma.userNotification.findFirst({
        where: { vendorId: v1.id, broadcastId: bFilterId },
      })
    );
    console.log("✓ Scenarios 7-10: All Super Admin Broadcast audiences & multi-device rich payloads verified");

    // -----------------------------------------------------------------------
    // TEST 11 & 12: Scheduled Broadcast Dispatch + Cancel Scheduled Broadcast
    // -----------------------------------------------------------------------
    const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const bSched1 = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Scheduled Dispatch ${ts}`,
        message: "Future scheduled broadcast",
        broadcastType: "GENERAL_ANNOUNCEMENT",
        audienceType: "SPECIFIC_VENDOR",
        targetVendorIds: [v1.id],
        sendNow: false,
        scheduledAt: futureIso,
      }),
    });
    assert.equal(bSched1.status, 201);
    const bSched1Id = bSched1.body.data.broadcast.id as string;
    createdBroadcastIds.push(bSched1Id);
    assert.equal(bSched1.body.data.broadcast.status, "SCHEDULED");
    assert.equal(
      await prisma.userNotification.count({ where: { broadcastId: bSched1Id } }),
      0,
      "Scheduled broadcast must NOT send prematurely"
    );

    // Simulate scheduled time reached & invoke scheduler runner
    await prisma.broadcastNotification.update({
      where: { id: bSched1Id },
      data: { scheduledAt: new Date(Date.now() - 1000) },
    });
    const schedProcessed = await processDueScheduledBroadcasts();
    assert.ok(schedProcessed >= 1);
    const schedAfter = await prisma.broadcastNotification.findUniqueOrThrow({
      where: { id: bSched1Id },
    });
    assert.notEqual(schedAfter.status, "SCHEDULED");
    assert.equal(
      await prisma.userNotification.count({ where: { broadcastId: bSched1Id } }),
      1
    );

    // 12. Create + Cancel scheduled broadcast
    const bSched2 = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Cancel Scheduled ${ts}`,
        message: "To be cancelled",
        broadcastType: "GENERAL_ANNOUNCEMENT",
        audienceType: "SPECIFIC_VENDOR",
        targetVendorIds: [v1.id],
        sendNow: false,
        scheduledAt: futureIso,
      }),
    });
    assert.equal(bSched2.status, 201);
    const bSched2Id = bSched2.body.data.broadcast.id as string;
    createdBroadcastIds.push(bSched2Id);

    const cancelRes = await jsonFetch(
      `/api/admin/notifications/broadcasts/${bSched2Id}/cancel`,
      { method: "POST", token: superToken }
    );
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.broadcast.status, "CANCELLED");
    console.log("✓ Scenarios 11 & 12: Scheduled broadcast dispatch & cancellation verified");

    // -----------------------------------------------------------------------
    // TEST 13 & 14: Read Notification, Broadcast Read Stats, Mark All Read, Delete
    // -----------------------------------------------------------------------
    const v1UnreadBefore = await jsonFetch("/api/notifications/unread-count", {
      token: v1Token,
    });
    assert.equal(v1UnreadBefore.status, 200);
    const countBefore = v1UnreadBefore.body.data.unreadCount as number;
    assert.ok(countBefore >= 3);

    assert.ok(v1GotBroadcast);
    const getOneRes = await jsonFetch(`/api/notifications/${v1GotBroadcast.id}`, {
      token: v1Token,
    });
    assert.equal(getOneRes.status, 200);
    assert.equal(getOneRes.body.data.notification.id, v1GotBroadcast.id);

    const markOneRes = await jsonFetch(
      `/api/notifications/${v1GotBroadcast.id}/read`,
      { method: "PATCH", token: v1Token }
    );
    assert.equal(markOneRes.status, 200);
    assert.equal(markOneRes.body.data.unreadCount, countBefore - 1);

    // Broadcast detail shows readCount incremented
    const bDetailRes = await jsonFetch(
      `/api/admin/notifications/broadcasts/${bVendorsId}`,
      { token: superToken }
    );
    assert.equal(bDetailRes.status, 200);
    assert.ok(bDetailRes.body.data.readStats.readCount >= 1);

    // Mark all read -> 0
    const markAllRes = await jsonFetch("/api/notifications/read-all", {
      method: "PATCH",
      token: v1Token,
    });
    assert.equal(markAllRes.status, 200);
    assert.equal(markAllRes.body.data.unreadCount, 0);

    // Soft Delete single notification
    const delNotifRes = await jsonFetch(`/api/notifications/${v1GotBroadcast.id}`, {
      method: "DELETE",
      token: v1Token,
    });
    assert.equal(delNotifRes.status, 200);
    assert.equal(delNotifRes.body.data.deleted, true);

    const inboxAfterDel = await jsonFetch("/api/notifications?limit=100", {
      token: v1Token,
    });
    assert.equal(
      inboxAfterDel.body.data.notifications.some(
        (n: any) => n.id === v1GotBroadcast.id
      ),
      false
    );
    console.log("✓ Scenarios 13 & 14: Read tracking, broadcast read analytics, mark-all-read, & delete verified");

    // -----------------------------------------------------------------------
    // TEST 16 & 17: Receipt Check + Dead Token Deactivation + Retry Failed Deliveries
    // -----------------------------------------------------------------------
    const ticketIdsToCheck = Array.from(ticketToTokenMap.keys()).slice(0, 5);
    const checkRcRes = await jsonFetch("/api/admin/notifications/check-receipts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({ ticketIds: ticketIdsToCheck }),
    });
    assert.equal(checkRcRes.status, 200);
    assert.equal(checkRcRes.body.data.okCount, ticketIdsToCheck.length);

    // Verify v2's dead token was deactivated on DeviceNotRegistered
    const deadDeviceRow = await prisma.pushDeviceToken.findUnique({
      where: { expoPushToken: v2DeadToken },
    });
    assert.equal(deadDeviceRow?.isActive, false, "DeviceNotRegistered auto-deactivates token");

    // Register a healthy token for v2 and force transient failure on first send, then retry!
    const v2RetryToken = `ExponentPushToken[qa-v2-retry-${ts}]`;
    await jsonFetch("/api/notifications/register-token", {
      method: "POST",
      token: v2Token,
      body: JSON.stringify({
        expoPushToken: v2RetryToken,
        platform: "android",
        deviceId: `v2ret-${ts}`,
      }),
    });
    failSendTokenSet.add(v2RetryToken);

    const bRetryTestRes = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Retry Flow ${ts}`,
        message: "Initial failure then retry",
        broadcastType: "SYSTEM_NOTIFICATION",
        audienceType: "SPECIFIC_VENDOR",
        targetVendorIds: [v2.id],
        sendNow: true,
        processSynchronously: true,
      }),
    });
    assert.equal(bRetryTestRes.status, 202);
    const bRetryId = bRetryTestRes.body.data.broadcast.id as string;
    createdBroadcastIds.push(bRetryId);
    assert.equal(bRetryTestRes.body.data.broadcast.status, "FAILED");
    assert.ok(bRetryTestRes.body.data.broadcast.failedDeliveries >= 1);

    // Clear simulated failure and retry
    failSendTokenSet.delete(v2RetryToken);
    const retryRes = await jsonFetch(
      `/api/admin/notifications/broadcasts/${bRetryId}/retry`,
      { method: "POST", token: superToken }
    );
    assert.equal(retryRes.status, 200);
    assert.ok(retryRes.body.data.succeededCount >= 1);
    assert.equal(retryRes.body.data.broadcast.status, "SENT");
    console.log("✓ Scenarios 16 & 17: Push receipts, DeviceNotRegistered cleanup, & retry recovery verified");

    // -----------------------------------------------------------------------
    // TEST 18: Idempotency & Duplicate Prevention
    // -----------------------------------------------------------------------
    const dupKey = `qa_outbox_dup_${ts}`;
    createdOutboxKeys.push(dupKey);
    await enqueueOutboxNotifications(prisma, [
      {
        idempotencyKey: dupKey,
        ownerRole: "vendor",
        userId: v1.id,
        category: "wallet",
        type: "idempotency_test",
        title: "Idempotent Test Notification",
        body: "First and only emission",
      },
    ]);
    await enqueueOutboxNotifications(prisma, [
      {
        idempotencyKey: dupKey,
        ownerRole: "vendor",
        userId: v1.id,
        category: "wallet",
        type: "idempotency_test",
        title: "Idempotent Test Notification",
        body: "Duplicate attempt",
      },
    ]);
    await flushNotificationOutboxByKeys([dupKey]);

    const dupNotifCount = await prisma.userNotification.count({
      where: { idempotencyKey: dupKey },
    });
    assert.equal(dupNotifCount, 1, "Idempotency key prevents duplicate notifications");

    const bIdempKey = `qa_bcast_dup_${ts}`;
    const bIdemp1 = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Idemp Broadcast ${ts}`,
        message: "Once only",
        broadcastType: "GENERAL_ANNOUNCEMENT",
        audienceType: "SPECIFIC_VENDOR",
        targetVendorIds: [v1.id],
        idempotencyKey: bIdempKey,
        sendNow: true,
        processSynchronously: true,
      }),
    });
    assert.equal(bIdemp1.status, 202);
    createdBroadcastIds.push(bIdemp1.body.data.broadcast.id);

    const bIdemp2 = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Idemp Broadcast ${ts}`,
        message: "Once only",
        broadcastType: "GENERAL_ANNOUNCEMENT",
        audienceType: "SPECIFIC_VENDOR",
        targetVendorIds: [v1.id],
        idempotencyKey: bIdempKey,
        sendNow: true,
        processSynchronously: true,
      }),
    });
    assert.equal(bIdemp2.status, 202);
    assert.equal(
      bIdemp2.body.data.broadcast.id,
      bIdemp1.body.data.broadcast.id,
      "Broadcast idempotencyKey returns existing broadcast instead of duplicating"
    );
    console.log("✓ Scenario 18: Financial outbox & broadcast idempotency verified");

    // -----------------------------------------------------------------------
    // TEST 19: Security, RBAC & Upload Validation
    // -----------------------------------------------------------------------
    const rbacChecks = await Promise.all([
      jsonFetch("/api/notifications", {}), // unauth 401
      jsonFetch("/api/admin/notifications/broadcasts", {
        method: "POST",
        token: v1Token, // vendor 403
        body: JSON.stringify({ title: "Hack", message: "Nope" }),
      }),
      jsonFetch("/api/admin/notifications/broadcasts", {
        method: "POST",
        token: c1Token, // client 403
        body: JSON.stringify({ title: "Hack", message: "Nope" }),
      }),
      jsonFetch("/api/admin/notifications/broadcasts", {
        method: "POST",
        token: staffToken, // regular staff admin 403
        body: JSON.stringify({ title: "Hack", message: "Nope" }),
      }),
      jsonFetch("/api/notifications/broadcast", {
        method: "POST",
        token: staffToken, // regular staff admin 403 on legacy route too
        body: JSON.stringify({ title: "Hack", message: "Nope" }),
      }),
    ]);
    assert.equal(rbacChecks[0].status, 401);
    assert.equal(rbacChecks[1].status, 403);
    assert.equal(rbacChecks[2].status, 403);
    assert.equal(rbacChecks[3].status, 403);
    assert.equal(rbacChecks[4].status, 403);

    // Reject non-image upload
    const badFileForm = new FormData();
    badFileForm.append(
      "image",
      new Blob(["not an image"], { type: "text/plain" }),
      "payload.txt"
    );
    const badUploadRes = await jsonFetch("/api/admin/notifications/upload-image", {
      method: "POST",
      token: superToken,
      body: badFileForm,
    });
    assert.equal(badUploadRes.status, 400);
    console.log("✓ Scenario 19: SuperAdmin RBAC (401/403) & upload sanitization verified");

    // -----------------------------------------------------------------------
    // TEST 20: Large Batch Non-Blocking Async Dispatch (108 Recipients across 2 batches)
    // -----------------------------------------------------------------------
    const batchClients = Array.from({ length: 108 }, (_, idx) => ({
      firstName: "Batch",
      lastName: `U${idx}`,
      email: `qa_batch_${idx}_${ts}@qa_audit.test`,
      mobile: `+9194${String(10000000 + idx).slice(-8)}`,
      status: "active" as const,
      isActive: true,
      isBlocked: false,
      businessType: `QA_BATCH_${ts}`,
    }));
    await prisma.clientAccount.createMany({ data: batchClients });
    const createdBatchRows = await prisma.clientAccount.findMany({
      where: { businessType: `QA_BATCH_${ts}` },
      select: { id: true },
    });
    const batchClientIds = createdBatchRows.map((r) => r.id);
    createdClientIds.push(...batchClientIds);
    assert.equal(batchClientIds.length, 108);

    const bLargeRes = await jsonFetch("/api/admin/notifications/broadcasts", {
      method: "POST",
      token: superToken,
      body: JSON.stringify({
        title: `QA Large Batch 108 ${ts}`,
        message: "Chunked batch dispatch test",
        broadcastType: "GENERAL_ANNOUNCEMENT",
        audienceType: "FILTERED_USERS",
        audienceFilters: {
          targetRole: "client",
          businessType: `QA_BATCH_${ts}`,
        },
        sendNow: true,
        processSynchronously: false, // verify real async non-blocking queue
      }),
    });
    assert.equal(bLargeRes.status, 202);
    const bLargeId = bLargeRes.body.data.broadcast.id as string;
    createdBroadcastIds.push(bLargeId);

    await waitForCondition(async () => {
      const b = await prisma.broadcastNotification.findUnique({
        where: { id: bLargeId },
      });
      return b?.status === "SENT" && b.totalRecipients === 108;
    }, "Async 108-recipient chunked broadcast completion");

    const largeCreatedCount = await prisma.userNotification.count({
      where: { broadcastId: bLargeId },
    });
    assert.equal(largeCreatedCount, 108);
    console.log("✓ Scenario 20: Non-blocking 108-recipient chunked broadcast verified");

    console.log("\nALL 20 NOTIFICATION & BROADCAST QA SCENARIOS PASSED!");
  } finally {
    if (server && server.listening) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
    await new Promise((r) => setTimeout(r, 350));
    setExpoTransportForTests(null);

    const [staleVendors, staleClients, staleAdmins, staleDests, staleBroadcasts] =
      await Promise.all([
        prisma.vendor.findMany({
          where: { email: { endsWith: "@qa_audit.test" } },
          select: { id: true },
        }),
        prisma.clientAccount.findMany({
          where: { email: { endsWith: "@qa_audit.test" } },
          select: { id: true },
        }),
        prisma.adminAccount.findMany({
          where: { email: { endsWith: "@qa_audit.test" } },
          select: { id: true },
        }),
        prisma.paymentDestination.findMany({
          where: { name: { startsWith: "QA Escrow " } },
          select: { id: true },
        }),
        prisma.broadcastNotification.findMany({
          where: { title: { startsWith: "QA " } },
          select: { id: true },
        }),
      ]);
    for (const r of staleVendors) {
      if (!createdVendorIds.includes(r.id)) createdVendorIds.push(r.id);
    }
    for (const r of staleClients) {
      if (!createdClientIds.includes(r.id)) createdClientIds.push(r.id);
    }
    for (const r of staleAdmins) {
      if (!createdAdminIds.includes(r.id)) createdAdminIds.push(r.id);
    }
    for (const r of staleDests) {
      if (!createdDestIds.includes(r.id)) createdDestIds.push(r.id);
    }
    for (const r of staleBroadcasts) {
      if (!createdBroadcastIds.includes(r.id)) createdBroadcastIds.push(r.id);
    }

    await prisma.pushReceiptLog
      .deleteMany({ where: { expoPushToken: { startsWith: "ExponentPushToken[qa-" } } })
      .catch(() => {});

    if (createdOutboxKeys.length > 0) {
      await prisma.userNotification
        .deleteMany({ where: { idempotencyKey: { in: createdOutboxKeys } } })
        .catch(() => {});
      await prisma.notificationOutbox
        .deleteMany({ where: { idempotencyKey: { in: createdOutboxKeys } } })
        .catch(() => {});
    }

    if (createdBroadcastIds.length > 0) {
      await prisma.notificationDeliveryLog
        .deleteMany({ where: { broadcastId: { in: createdBroadcastIds } } })
        .catch(() => {});
      await prisma.userNotification
        .deleteMany({ where: { broadcastId: { in: createdBroadcastIds } } })
        .catch(() => {});
      await prisma.broadcastNotification
        .deleteMany({ where: { id: { in: createdBroadcastIds } } })
        .catch(() => {});
    }

    if (createdVendorIds.length > 0) {
      await prisma.notificationDeliveryLog
        .deleteMany({ where: { ownerRole: "vendor", userId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.userNotification
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.pushDeviceToken
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.notificationOutbox
        .deleteMany({ where: { ownerRole: "vendor", userId: { in: createdVendorIds } } })
        .catch(() => {});
    }

    if (createdClientIds.length > 0) {
      await prisma.notificationDeliveryLog
        .deleteMany({ where: { ownerRole: "client", userId: { in: createdClientIds } } })
        .catch(() => {});
      await prisma.userNotification
        .deleteMany({ where: { clientId: { in: createdClientIds } } })
        .catch(() => {});
      await prisma.pushDeviceToken
        .deleteMany({ where: { clientId: { in: createdClientIds } } })
        .catch(() => {});
      await prisma.notificationOutbox
        .deleteMany({ where: { ownerRole: "client", userId: { in: createdClientIds } } })
        .catch(() => {});
      await prisma.clientWithdrawal
        .deleteMany({ where: { clientId: { in: createdClientIds } } })
        .catch(() => {});
      await prisma.clientWalletTransaction
        .deleteMany({ where: { clientId: { in: createdClientIds } } })
        .catch(() => {});
      await prisma.clientTransaction
        .deleteMany({ where: { clientId: { in: createdClientIds } } })
        .catch(() => {});
      await prisma.clientAccount
        .deleteMany({ where: { id: { in: createdClientIds } } })
        .catch(() => {});
    }

    if (createdVendorIds.length > 0) {
      await prisma.auditLog
        .deleteMany({
          where: {
            OR: [
              { actor: { in: createdVendorIds } },
              { targetId: { in: createdVendorIds } },
            ],
          },
        })
        .catch(() => {});
      await prisma.paymentConfirmation
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.topUpRequest
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.vendorWithdrawal
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.walletTransaction
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.vendorWallet
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.tierMovementLog
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.vendorTierAchievement
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.vendorMonthlyTier
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.fcfsQueue
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.vendorPaymentWallet
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.vendorBankAccount
        .deleteMany({ where: { vendorId: { in: createdVendorIds } } })
        .catch(() => {});
      await prisma.vendor
        .deleteMany({ where: { id: { in: createdVendorIds } } })
        .catch(() => {});
    }

    if (createdDestIds.length > 0) {
      await prisma.paymentDestination
        .deleteMany({ where: { id: { in: createdDestIds } } })
        .catch(() => {});
    }

    if (createdAdminIds.length > 0) {
      await prisma.auditLog
        .deleteMany({ where: { actor: { in: createdAdminIds } } })
        .catch(() => {});
      await prisma.adminAccount
        .deleteMany({ where: { id: { in: createdAdminIds } } })
        .catch(() => {});
    }

    for (const pid of uploadedPublicIds) {
      await destroyCloudinaryAsset(pid).catch(() => {});
    }

    await disconnectDatabase();
  }
};

runCompleteNotificationQaSuite().catch((err) => {
  console.error("Notification QA suite failed:", err);
  process.exit(1);
});

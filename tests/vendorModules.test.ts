import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { disconnectDatabase, prisma } from "../src/config/database.js";
import { env } from "../src/config/env.js";
import { setOtpEmailSenderForTests } from "../src/services/email.service.js";
import { seedDefaultTiers } from "../src/services/tier.service.js";
import {
  getKolkataDate,
  recalculateVendorMonthlyTier,
} from "../src/services/tierCalculation.service.js";
import {
  destroyCloudinaryAsset,
  extractCloudinaryPublicId,
} from "../src/utils/cloudinaryUpload.js";

const SAMPLE_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const runVendorModulesTests = async () => {
  const createdVendorIds: string[] = [];
  const createdDestIds: string[] = [];
  const createdTierIds: string[] = [];
  const createdClientIds: string[] = [];
  const uploadedPublicIds = new Set<string>();
  const capturedOtps = new Map<string, string>();
  let server: Server | null = null;

  setOtpEmailSenderForTests(async ({ toEmail, otp }) => {
    capturedOtps.set(toEmail.toLowerCase(), otp);
  });

  const trackCloudinaryUrl = (url?: string | null) => {
    const pid = extractCloudinaryPublicId(url);
    if (pid) uploadedPublicIds.add(pid);
  };

  try {
    await seedDefaultTiers();

    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const ts = Date.now();
    const testEmail = `vendor_mod_${ts}@example.com`;
    const localPhone = `97${String(ts).slice(-8)}`;
    const superAdminToken = jwt.sign(
      { id: crypto.randomUUID(), role: "super_admin", email: "super@moffin.test" },
      env.jwtSecret,
      { expiresIn: "1h" }
    );
    const adminToken = jwt.sign(
      { id: crypto.randomUUID(), role: "admin", email: "admin@moffin.test" },
      env.jwtSecret,
      { expiresIn: "1h" }
    );

    const jsonFetch = async (
      path: string,
      options: RequestInit & { token?: string } = {}
    ) => {
      const { token, headers, ...rest } = options;
      const res = await fetch(`${baseUrl}${path}`, {
        ...rest,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(headers ?? {}),
        },
      });
      const json = (await res.json()) as {
        success: boolean;
        message: string;
        data?: any;
      };
      return { status: res.status, body: json };
    };

    const formFetch = async (
      path: string,
      form: FormData,
      token: string,
      method = "POST"
    ) => {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const json = (await res.json()) as {
        success: boolean;
        message: string;
        data?: any;
      };
      return { status: res.status, body: json };
    };

    // -------------------------------------------------------------------------
    // 1. Register + Verify OTP via untouched auth flow (creates real Vendor)
    // -------------------------------------------------------------------------
    const regRes = await jsonFetch("/api/vendors/register", {
      method: "POST",
      body: JSON.stringify({
        firstName: "Aarav",
        lastName: "Tester",
        email: testEmail,
        mobileNumber: localPhone,
        countryIso: "IN",
        countryCode: "+91",
        password: "Password@123",
      }),
    });
    assert.equal(regRes.status, 201, `Register failed: ${regRes.body.message}`);
    const otp = capturedOtps.get(testEmail.toLowerCase());
    assert.ok(otp, "Captured signup OTP");

    const verifyRes = await jsonFetch("/api/vendors/verify-otp", {
      method: "POST",
      body: JSON.stringify({ email: testEmail, otp }),
    });
    assert.equal(verifyRes.status, 200);
    const vendorToken = verifyRes.body.data.token as string;
    const vendorId = verifyRes.body.data.vendor.id as string;
    createdVendorIds.push(vendorId);
    console.log("✓ Group 1: Test vendor created & authenticated via untouched auth flow");

    // Concurrent dashboard initialization burst (must not throw P2002 upsert conflicts)
    const burstResponses = await Promise.all([
      jsonFetch("/api/vendors/wallet", { token: vendorToken }),
      jsonFetch("/api/vendors/wallet/overview-stats?timeframe=month", { token: vendorToken }),
      jsonFetch("/api/vendors/fcfs-status", { token: vendorToken }),
      jsonFetch("/api/vendors/tier-progress", { token: vendorToken }),
      jsonFetch("/api/vendors/withdrawals", { token: vendorToken }),
      jsonFetch("/api/vendors/profile", { token: vendorToken }),
    ]);
    for (const r of burstResponses) {
      assert.equal(r.status, 200, `Concurrent init burst failed: ${r.body.message}`);
    }
    console.log("✓ Group 1B: Concurrent wallet/FCFS/tier initialization burst succeeded cleanly");

    // -------------------------------------------------------------------------
    // 2. Admin RBAC Guards & Country Detection
    // -------------------------------------------------------------------------
    const unauthAdmin = await jsonFetch("/api/admin/vendors");
    assert.equal(unauthAdmin.status, 401);

    const vendorOnAdmin = await jsonFetch("/api/admin/vendors", {
      token: vendorToken,
    });
    assert.equal(vendorOnAdmin.status, 403);

    const basicAdminMutation = await jsonFetch(`/api/admin/vendors/${vendorId}/approve`, {
      method: "PATCH",
      token: adminToken,
    });
    assert.equal(basicAdminMutation.status, 403);

    const detectRes = await jsonFetch(
      "/api/vendors/detect-country?timezone=Asia/Kolkata"
    );
    assert.equal(detectRes.status, 200);
    assert.equal(detectRes.body.data.country.iso2, "IN");
    console.log("✓ Group 2: Admin RBAC (401/403) & Geo country detection verified");

    // -------------------------------------------------------------------------
    // 3. Tiers Seeding & Admin Tier CRUD
    // -------------------------------------------------------------------------
    const tiersList = await jsonFetch("/api/vendors/tiers", { token: vendorToken });
    assert.equal(tiersList.status, 200);
    assert.ok(tiersList.body.data.tiers.length >= 31, "At least 31 seeded tiers");

    const createTierRes = await jsonFetch("/api/admin/tiers", {
      method: "POST",
      token: superAdminToken,
      body: JSON.stringify({
        name: `TestTier-${ts}`,
        displayName: `TestTier-${ts}`,
        divisionGroup: "Ace",
        minTopUp: 2000000000,
        maxTopUp: 2500000000,
        commissionRate: 6.5,
        orderPriority: 999,
      }),
    });
    assert.equal(createTierRes.status, 201, createTierRes.body.message);
    const createdTierId = createTierRes.body.data.tier.id as string;
    createdTierIds.push(createdTierId);

    const updTierRes = await jsonFetch(`/api/admin/tiers/${createdTierId}`, {
      method: "PATCH",
      token: superAdminToken,
      body: JSON.stringify({ commissionRate: 6.75 }),
    });
    assert.equal(updTierRes.status, 200);
    assert.equal(updTierRes.body.data.tier.commissionRate, 6.75);

    const delTierRes = await jsonFetch(`/api/admin/tiers/${createdTierId}`, {
      method: "DELETE",
      token: superAdminToken,
    });
    assert.equal(delTierRes.status, 200);
    console.log("✓ Group 3: 31 default tiers + Admin tier CRUD verified");

    // -------------------------------------------------------------------------
    // 4. Vendor Full Profile Read & Non-Auth Profile Update
    // -------------------------------------------------------------------------
    const profRead = await jsonFetch("/api/vendors/profile", { token: vendorToken });
    assert.equal(profRead.status, 200);
    assert.equal(profRead.body.data.vendor.email, testEmail);

    const profUpdate = await jsonFetch("/api/vendors/profile", {
      method: "PUT",
      token: vendorToken,
      body: JSON.stringify({
        firstName: "AaravUpdated",
        telegramId: "@aarav_moffin",
        whatsappNumber: localPhone,
        whatsappCountryIso: "IN",
      }),
    });
    assert.equal(profUpdate.status, 200);
    assert.equal(profUpdate.body.data.vendor.firstName, "AaravUpdated");
    assert.equal(profUpdate.body.data.vendor.telegramId, "@aarav_moffin");
    assert.equal(profUpdate.body.data.vendor.email, testEmail, "Email unchanged");
    console.log("✓ Group 4: Vendor profile read & non-auth update verified");

    // -------------------------------------------------------------------------
    // 5. Vendor Documents Upload (Cloudinary), Admin Review & Delete
    // -------------------------------------------------------------------------
    const docForm = new FormData();
    docForm.append("documentType", "pan_card");
    docForm.append("title", "PAN Card Verification");
    docForm.append(
      "document",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "pan.png"
    );
    const uploadDocRes = await formFetch(
      "/api/vendors/documents",
      docForm,
      vendorToken
    );
    assert.equal(uploadDocRes.status, 201, uploadDocRes.body.message);
    const docId = uploadDocRes.body.data.document.id as string;
    trackCloudinaryUrl(uploadDocRes.body.data.document.fileUrl);

    const listDocsRes = await jsonFetch("/api/vendors/documents", {
      token: vendorToken,
    });
    assert.equal(listDocsRes.status, 200);
    assert.equal(listDocsRes.body.data.documents.length, 1);

    const reviewDocRes = await jsonFetch(
      `/api/admin/vendors/${vendorId}/documents/${docId}/review`,
      {
        method: "PATCH",
        token: superAdminToken,
        body: JSON.stringify({ status: "approved", notes: "Verified PAN" }),
      }
    );
    assert.equal(reviewDocRes.status, 200);
    assert.equal(reviewDocRes.body.data.document.status, "approved");

    const delDocRes = await jsonFetch(`/api/vendors/documents/${docId}`, {
      method: "DELETE",
      token: vendorToken,
    });
    assert.equal(delDocRes.status, 200);
    console.log("✓ Group 5: Vendor document Cloudinary upload, admin review & delete verified");

    // -------------------------------------------------------------------------
    // 6. Bank Accounts & Payment Wallets / UPI CRUD
    // -------------------------------------------------------------------------
    const addBank1 = await jsonFetch("/api/vendors/bank-accounts", {
      method: "POST",
      token: vendorToken,
      body: JSON.stringify({
        accountNumber: "112233445566",
        ifscCode: "HDFC0001234",
        bankName: "HDFC Bank",
        accountHolderName: "Aarav Tester",
        branchName: "Indiranagar",
      }),
    });
    assert.equal(addBank1.status, 201);
    const bank1Id = addBank1.body.data.bankAccount.id as string;
    assert.equal(addBank1.body.data.bankAccount.isDefault, true);

    const addBank2 = await jsonFetch("/api/vendors/bank-accounts", {
      method: "POST",
      token: vendorToken,
      body: JSON.stringify({
        accountNumber: "998877665544",
        ifscCode: "ICIC0000111",
        bankName: "ICICI Bank",
        accountHolderName: "Aarav Tester",
        branchName: "Koramangala",
      }),
    });
    assert.equal(addBank2.status, 201);
    const bank2Id = addBank2.body.data.bankAccount.id as string;

    const setDefBank = await jsonFetch(
      `/api/vendors/bank-accounts/${bank2Id}/default`,
      { method: "PATCH", token: vendorToken }
    );
    assert.equal(setDefBank.status, 200);
    assert.equal(setDefBank.body.data.bankAccount.isDefault, true);

    const delBank1 = await jsonFetch(`/api/vendors/bank-accounts/${bank1Id}`, {
      method: "DELETE",
      token: vendorToken,
    });
    assert.equal(delBank1.status, 200);

    const walletForm = new FormData();
    walletForm.append("walletName", "PhonePe UPI");
    walletForm.append("walletId", `aarav_${ts}@ybl`);
    walletForm.append(
      "qrCode",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "qr.png"
    );
    const addWalletRes = await formFetch(
      "/api/vendors/wallets",
      walletForm,
      vendorToken
    );
    assert.equal(addWalletRes.status, 201, addWalletRes.body.message);
    const walletSubId = addWalletRes.body.data.wallet.id as string;
    trackCloudinaryUrl(addWalletRes.body.data.wallet.qrCode);

    const updWalletRes = await jsonFetch(`/api/vendors/wallets/${walletSubId}`, {
      method: "PUT",
      token: vendorToken,
      body: JSON.stringify({ walletName: "GPay UPI" }),
    });
    assert.equal(updWalletRes.status, 200);
    assert.equal(updWalletRes.body.data.wallet.walletName, "GPay UPI");
    console.log("✓ Group 6: Bank Accounts & Payment Wallets (with QR upload) CRUD verified");

    // -------------------------------------------------------------------------
    // 7. Admin Approves Vendor & Company Payment Destinations
    // -------------------------------------------------------------------------
    const approveVendorRes = await jsonFetch(
      `/api/admin/vendors/${vendorId}/approve`,
      { method: "PATCH", token: superAdminToken }
    );
    assert.equal(approveVendorRes.status, 200);
    assert.equal(approveVendorRes.body.data.vendor.verificationStatus, "approved");

    const createDest1 = await jsonFetch("/api/admin/payment-destinations", {
      method: "POST",
      token: superAdminToken,
      body: JSON.stringify({
        type: "bank",
        name: `Test Co Bank ${ts}`,
        bankName: "SBI Treasury",
        accountNumber: `44556677${String(ts).slice(-4)}`,
        ifscCode: "SBIN0004321",
        accountHolderName: "Moffin Escrow Pvt Ltd",
        branchName: "Mumbai Fort",
        countryIso: "IN",
      }),
    });
    assert.equal(createDest1.status, 201, createDest1.body.message);
    const destId = createDest1.body.data.destination.id as string;
    createdDestIds.push(destId);

    const vendorDestList = await jsonFetch("/api/vendors/payment-destinations", {
      token: vendorToken,
    });
    assert.equal(vendorDestList.status, 200);
    assert.ok(
      vendorDestList.body.data.destinations.some((d: any) => d.id === destId)
    );
    console.log("✓ Group 7: Admin vendor approval + payment destination creation & filtering verified");

    // -------------------------------------------------------------------------
    // 8. Top-Up -> Admin Respond -> Payment Proof Upload -> Admin Approve -> Wallet & Tier Promotion
    // -------------------------------------------------------------------------
    const topUpAmount = 2500000; // ₹25L triggers higher tier promotion cleanly!
    const createTopUp = await jsonFetch("/api/vendors/topups", {
      method: "POST",
      token: vendorToken,
      body: JSON.stringify({
        requestedAmount: topUpAmount,
        preferredPaymentMethod: "bank",
        requestedDestinationIds: [destId],
        selectedBankAccountIds: [bank2Id],
        notes: "Integration test top-up",
      }),
    });
    assert.equal(createTopUp.status, 201, createTopUp.body.message);
    const topUpUuid = createTopUp.body.data.topUpRequestId as string;

    const respondTopUp = await jsonFetch(`/api/admin/topups/${topUpUuid}/respond`, {
      method: "POST",
      token: superAdminToken,
      body: JSON.stringify({
        selectedDestinationIds: [destId],
        approvedAmount: topUpAmount,
        adminMessage: "Please transfer to Treasury account",
      }),
    });
    assert.equal(respondTopUp.status, 200, respondTopUp.body.message);

    const testUtr = `UTR${ts}`;
    const utrFreeBefore = await jsonFetch(
      `/api/vendors/topups/check-transaction-id?transactionId=${testUtr}`,
      { token: vendorToken }
    );
    assert.equal(utrFreeBefore.status, 200);
    assert.equal(utrFreeBefore.body.data.isUnique, true);

    const proofForm = new FormData();
    proofForm.append("amountPaid", String(topUpAmount));
    proofForm.append("paymentDestinationId", destId);
    proofForm.append("paymentMethod", "bank");
    proofForm.append("transactionId", testUtr);
    proofForm.append("note", "RTGS settled");
    proofForm.append(
      "paymentProof",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "receipt.png"
    );
    const confirmPayRes = await formFetch(
      `/api/vendors/topups/${topUpUuid}/confirm-payment`,
      proofForm,
      vendorToken
    );
    assert.equal(confirmPayRes.status, 201, confirmPayRes.body.message);
    const confirmationUuid = confirmPayRes.body.data.id as string;
    trackCloudinaryUrl(confirmPayRes.body.data.paymentProof);

    const utrTakenAfter = await jsonFetch(
      `/api/vendors/topups/check-transaction-id?transactionId=${testUtr}`,
      { token: vendorToken }
    );
    assert.equal(utrTakenAfter.body.data.isUnique, false);

    const adminApproveTopUp = await jsonFetch(
      `/api/admin/payment-confirmations/${confirmationUuid}/approve`,
      { method: "POST", token: superAdminToken }
    );
    assert.equal(adminApproveTopUp.status, 200, adminApproveTopUp.body.message);
    assert.equal(adminApproveTopUp.body.data.walletBalance, topUpAmount);

    const walletRes = await jsonFetch("/api/vendors/wallet", { token: vendorToken });
    assert.equal(walletRes.status, 200);
    assert.equal(walletRes.body.data.wallet.balance, topUpAmount);

    const progressRes = await jsonFetch("/api/vendors/tier-progress", {
      token: vendorToken,
    });
    assert.equal(progressRes.status, 200);
    assert.ok(progressRes.body.data.totalMonthlyTopUp >= topUpAmount);
    assert.ok(
      progressRes.body.data.effectiveCommissionRate > 1.0,
      "Tier promoted above Bronze V"
    );

    const movementsRes = await jsonFetch("/api/vendors/tier-movements", {
      token: vendorToken,
    });
    assert.equal(movementsRes.status, 200);
    assert.ok(movementsRes.body.data.movements.length >= 1);

    const ledgerRes = await jsonFetch("/api/vendors/wallet/transactions", {
      token: vendorToken,
    });
    assert.equal(ledgerRes.status, 200);
    assert.ok(
      ledgerRes.body.data.transactions.some(
        (t: any) => t.transactionType === "CREDIT_TOPUP"
      )
    );
    console.log("✓ Group 8: Top-Up -> Proof Upload -> Admin Approve -> Wallet Credit & Tier Promotion verified");

    // -------------------------------------------------------------------------
    // 9. Admin Manual Commission Override & Restore + Tier Analytics
    // -------------------------------------------------------------------------
    const manualSet = await jsonFetch(
      `/api/admin/vendors/${vendorId}/manual-commission`,
      {
        method: "POST",
        token: superAdminToken,
        body: JSON.stringify({ commissionRate: 2.5, reason: "VIP promo rate" }),
      }
    );
    assert.equal(manualSet.status, 200);
    assert.equal(manualSet.body.data.commissionMode, "MANUAL");
    assert.equal(manualSet.body.data.effectiveCommissionRate, 2.5);

    const manualRm = await jsonFetch(
      `/api/admin/vendors/${vendorId}/manual-commission`,
      { method: "DELETE", token: superAdminToken }
    );
    assert.equal(manualRm.status, 200);
    assert.equal(manualRm.body.data.commissionMode, "AUTO");

    const setFixed2Percent = await jsonFetch(
      `/api/admin/vendors/${vendorId}/manual-commission`,
      {
        method: "POST",
        token: superAdminToken,
        body: JSON.stringify({ commissionRate: 2.0, reason: "Deterministic test rate" }),
      }
    );
    assert.equal(setFixed2Percent.status, 200);
    console.log("✓ Group 9: Admin manual commission override & auto-restore verified");

    // -------------------------------------------------------------------------
    // 10. FCFS Reorder -> Client Allocation -> Payment Submit -> Vendor Approve & Reject
    // -------------------------------------------------------------------------
    const reorderRes = await jsonFetch("/api/admin/fcfs/reorder", {
      method: "PATCH",
      token: superAdminToken,
      body: JSON.stringify({ vendorId, newPriorityPosition: 1 }),
    });
    assert.equal(reorderRes.status, 200, reorderRes.body.message);

    const testClient = await prisma.clientAccount.create({
      data: {
        firstName: "Riya",
        lastName: "Client",
        email: `client_${ts}@example.com`,
        mobile: `+9196${String(ts).slice(-8)}`,
        balance: 0,
      },
    });
    createdClientIds.push(testClient.id);

    const clientToken = jwt.sign(
      { id: testClient.id, role: "client", email: testClient.email },
      env.jwtSecret,
      { expiresIn: "1h" }
    );

    const unauthAlloc = await jsonFetch("/api/client/transactions/allocate", {
      method: "POST",
      body: JSON.stringify({
        clientId: testClient.id,
        requestedAmount: 1000,
      }),
    });
    assert.equal(unauthAlloc.status, 401, "Unauthenticated allocation must return 401");

    const idorAlloc = await jsonFetch("/api/client/transactions/allocate", {
      method: "POST",
      token: clientToken,
      body: JSON.stringify({
        clientId: crypto.randomUUID(),
        requestedAmount: 1000,
      }),
    });
    assert.equal(idorAlloc.status, 403, "Cross-client allocation IDOR must return 403");

    // Allocation #1 -> Will be Approved (earns 2% commission on ₹1,500,000 = ₹30,000 >= ₹25,000 min withdrawal!)
    const alloc1 = await jsonFetch("/api/client/transactions/allocate", {
      method: "POST",
      token: clientToken,
      body: JSON.stringify({
        clientId: testClient.id,
        requestedAmount: 1500000,
        paymentMethod: "wallet",
        clientReference: `REF-${ts}-1`,
      }),
    });
    assert.equal(alloc1.status, 200, alloc1.body.message);
    assert.equal(alloc1.body.data.vendor.id, vendorId);
    const txId1 = alloc1.body.data.transaction.transactionId as string;

    const clientSubmit1 = await jsonFetch("/api/client/payments/submit", {
      method: "POST",
      token: clientToken,
      body: JSON.stringify({
        clientId: testClient.id,
        paymentRequestId: txId1,
        amount: 1500000,
        paymentMethod: "wallet",
        transactionId: `CUTR-${ts}-1`,
        walletId: `aarav_${ts}@ybl`,
      }),
    });
    assert.equal(clientSubmit1.status, 200, clientSubmit1.body.message);

    const incomingList = await jsonFetch("/api/vendors/payment-requests", {
      token: vendorToken,
    });
    assert.equal(incomingList.status, 200);
    assert.ok(
      incomingList.body.data.transactions.some((t: any) => t.transactionId === txId1)
    );

    const approveClientPay = await jsonFetch(
      `/api/vendors/payment/${txId1}/approve`,
      { method: "POST", token: vendorToken }
    );
    assert.equal(approveClientPay.status, 200, approveClientPay.body.message);
    assert.equal(approveClientPay.body.data.commissionAmount, 30000);
    assert.equal(approveClientPay.body.data.vendorCommissionBalance, 30000);

    // Move back to #1 and test Rejection refund
    await jsonFetch("/api/admin/fcfs/reorder", {
      method: "PATCH",
      token: superAdminToken,
      body: JSON.stringify({ vendorId, newPriorityPosition: 1 }),
    });

    const alloc2 = await jsonFetch("/api/fcfs/allocate", {
      method: "POST",
      token: clientToken,
      body: JSON.stringify({
        clientId: testClient.id,
        requestedAmount: 50000,
        paymentMethod: "bank",
        clientReference: `REF-${ts}-2`,
      }),
    });
    assert.equal(alloc2.status, 200, alloc2.body.message);
    const txId2 = alloc2.body.data.transaction.transactionId as string;

    const rejectClientPay = await jsonFetch(
      `/api/vendors/payment/${txId2}/reject`,
      {
        method: "POST",
        token: vendorToken,
        body: JSON.stringify({ reason: "Amount not received" }),
      }
    );
    assert.equal(rejectClientPay.status, 200);

    const walletAfterReject = await jsonFetch("/api/vendors/wallet", {
      token: vendorToken,
    });
    assert.equal(
      walletAfterReject.body.data.wallet.balance,
      topUpAmount - 1500000,
      "Rejected allocation refunded back to vendor wallet"
    );
    console.log("✓ Group 10: FCFS allocation -> client submit -> vendor approve (commission) & reject (refund) verified");

    // -------------------------------------------------------------------------
    // 11. Vendor Commission Withdrawal (2x Silver V, Min ₹25k, Admin Proof & Approve)
    // -------------------------------------------------------------------------
    // Vendor currently has 1 Silver V achievement from Group 8 (this month)
    const blockedSingleSilver = await jsonFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: vendorToken,
      body: JSON.stringify({
        amount: 26000,
        destinationType: "bank",
        selectedAccountId: bank2Id,
      }),
    });
    assert.equal(
      blockedSingleSilver.status,
      403,
      "Blocks withdrawal when vendor only has 1 Silver V achievement"
    );
    assert.match(
      blockedSingleSilver.body.message,
      /Complete one more Silver V Tier achievement to unlock withdrawals\./
    );

    // Record a 2nd verified Silver V achievement in previous month via genuine approved top-up + confirmation
    const nowIst = getKolkataDate();
    const prevYear = nowIst.month === 1 ? nowIst.year - 1 : nowIst.year;
    const prevMonth = nowIst.month === 1 ? 12 : nowIst.month - 1;
    const prevMonthDate = new Date(Date.UTC(prevYear, prevMonth - 1, 15, 6, 0, 0));

    const prevTopUp = await prisma.topUpRequest.create({
      data: {
        topUpId: `TOP-PREV-${ts}`,
        vendorId,
        requestedAmount: 250000,
        preferredPaymentMethod: "bank",
        requestedDestinationIds: [destId],
        status: "COMPLETED",
        adminResponse: { approvedAmount: 250000 },
        createdAt: prevMonthDate,
      },
    });
    await prisma.paymentConfirmation.create({
      data: {
        confirmationId: `CNF-PREV-${ts}`,
        topUpRequestId: prevTopUp.id,
        vendorId,
        amountPaid: 250000,
        paymentDestinationId: destId,
        paymentMethod: "bank",
        transactionId: `UTR-PREV-${ts}`,
        transactionDate: prevMonthDate,
        paymentProof: "https://example.com/prev-proof.png",
        status: "APPROVED",
        verifiedAt: prevMonthDate,
        createdAt: prevMonthDate,
      },
    });
    await recalculateVendorMonthlyTier(vendorId, {
      targetYear: prevYear,
      targetMonth: prevMonth,
    });

    const eligCheck = await jsonFetch("/api/vendors/withdrawals/eligibility", {
      token: vendorToken,
    });
    assert.equal(eligCheck.status, 200);
    assert.equal(eligCheck.body.data.eligibility.silverVAchievementCount, 2);
    assert.equal(eligCheck.body.data.eligibility.isWithdrawalEligible, true);

    const belowMinWth = await jsonFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: vendorToken,
      body: JSON.stringify({
        amount: 24999,
        destinationType: "bank",
        selectedAccountId: bank2Id,
      }),
    });
    assert.equal(belowMinWth.status, 400, "Enforces ₹25,000 minimum");
    assert.equal(belowMinWth.body.message, "Minimum withdrawal amount is ₹25,000.");

    const createWth = await jsonFetch("/api/vendors/withdrawals", {
      method: "POST",
      token: vendorToken,
      body: JSON.stringify({
        amount: 26000,
        destinationType: "bank",
        selectedAccountId: bank2Id,
        notes: "Monthly commission payout",
      }),
    });
    assert.equal(createWth.status, 201, createWth.body.message);
    const wthCode = createWth.body.data.withdrawal.withdrawalId as string;

    const sendProofForm = new FormData();
    sendProofForm.append("transactionId", `WUTR-${ts}`);
    sendProofForm.append("adminNotes", "NEFT payout complete");
    sendProofForm.append(
      "paymentProof",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "payout.png"
    );
    const adminPayWth = await formFetch(
      `/api/admin/withdrawals/${wthCode}/send-payment`,
      sendProofForm,
      superAdminToken
    );
    assert.equal(adminPayWth.status, 200, adminPayWth.body.message);
    trackCloudinaryUrl(
      adminPayWth.body.data.withdrawal.adminPaymentDetails?.paymentProof
    );

    const approveWth = await jsonFetch(
      `/api/vendors/withdrawals/${wthCode}/approve`,
      { method: "POST", token: vendorToken }
    );
    assert.equal(approveWth.status, 200, approveWth.body.message);
    assert.equal(approveWth.body.data.commissionBalance, 4000);
    assert.equal(approveWth.body.data.totalWithdrawn, 26000);

    const overviewRes = await jsonFetch(
      "/api/vendors/wallet/overview-stats?timeframe=month",
      { token: vendorToken }
    );
    assert.equal(overviewRes.status, 200);
    assert.ok(overviewRes.body.data.stats.totalTopUp >= topUpAmount);
    assert.ok(overviewRes.body.data.stats.totalWithdraw >= 26000);

    const auditLogsRes = await jsonFetch("/api/admin/audit-logs", {
      token: adminToken,
    });
    assert.equal(auditLogsRes.status, 200);
    assert.ok(auditLogsRes.body.data.logs.length > 0);
    console.log("✓ Group 11: Commission withdrawals + overview stats + audit logs verified");

    console.log(
      "\nAll Main Backend Vendor Module integration tests passed (11/11 groups verified)!"
    );
  } finally {
    setOtpEmailSenderForTests(null);

    if (server && server.listening) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }

    // Clean up test rows cleanly without touching non-test database rows
    if (createdClientIds.length > 0) {
      await prisma.clientWalletTransaction.deleteMany({
        where: { clientId: { in: createdClientIds } },
      });
      await prisma.clientTransaction.deleteMany({
        where: { clientId: { in: createdClientIds } },
      });
      await prisma.clientAccount.deleteMany({
        where: { id: { in: createdClientIds } },
      });
    }

    if (createdVendorIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actor: { in: createdVendorIds } },
      });
      await prisma.paymentConfirmation.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.topUpRequest.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.vendorWithdrawal.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.walletTransaction.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.vendorWallet.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.tierMovementLog.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.vendorTierAchievement.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.vendorMonthlyTier.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.fcfsQueue.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.vendorDocument.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.vendorPaymentWallet.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.vendorBankAccount.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      });
      await prisma.vendor.deleteMany({
        where: { id: { in: createdVendorIds } },
      });
    }

    if (createdDestIds.length > 0) {
      await prisma.paymentDestination.deleteMany({
        where: { id: { in: createdDestIds } },
      });
    }
    if (createdTierIds.length > 0) {
      await prisma.vendorTier.deleteMany({
        where: { id: { in: createdTierIds } },
      });
    }

    for (const publicId of uploadedPublicIds) {
      await destroyCloudinaryAsset(publicId);
    }

    await disconnectDatabase();
  }
};

runVendorModulesTests().catch((err) => {
  console.error("Vendor modules test suite failed:", err);
  process.exit(1);
});

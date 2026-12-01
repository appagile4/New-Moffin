import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { disconnectDatabase, prisma } from "../src/config/database.js";
import { env } from "../src/config/env.js";
import { getSupabaseAdminClient } from "../src/services/adminAuth.service.js";

const SAMPLE_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const runAdminAndClientTests = async () => {
  let server: Server | null = null;
  let createdSuperAdminId: string | null = null;
  let createdStaffAdminId: string | null = null;
  let createdClientId: string | null = null;
  let createdSupabaseUserId: string | null = null;

  try {
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const ts = Date.now();
    const superEmail = `super_test_${ts}@example.com`;
    const superPass = `SuperPass!${ts}`;
    const staffEmail = `staff_test_${ts}@example.com`;
    const clientEmail = `client_test_${ts}@example.com`;
    const clientPass = `ClientPass!${ts}`;
    const clientMobile = `98${String(ts).slice(-8)}`;

    // Provision a PG SuperAdmin (testing lazy Supabase Auth sync + password + Supabase Email OTP)
    const superAdmin = await prisma.adminAccount.create({
      data: {
        name: "Test SuperAdmin",
        email: superEmail,
        passwordHash: await bcrypt.hash(superPass, 10),
        role: "super_admin",
        isActive: true,
      },
    });
    createdSuperAdminId = superAdmin.id;

    const staffAdmin = await prisma.adminAccount.create({
      data: {
        name: "Regular Admin",
        email: staffEmail,
        passwordHash: await bcrypt.hash(superPass, 10),
        role: "admin",
        isActive: true,
      },
    });
    createdStaffAdminId = staffAdmin.id;

    // 1. Non-superadmin blocked from portal login
    const staffLoginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: staffEmail, password: superPass }),
    });
    assert.equal(staffLoginRes.status, 403);

    // 2. Wrong password rejected
    const badPassRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: superEmail, password: "WrongPassword1!" }),
    });
    assert.equal(badPassRes.status, 401);

    // 3. SuperAdmin direct login with email & password -> verifies via Supabase Auth + PG SuperAdmin role
    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: superEmail, password: superPass }),
    });
    const loginBody = (await loginRes.json()) as {
      success: boolean;
      data: { token: string; admin: { email: string; role: string } };
    };
    assert.equal(loginRes.status, 200);
    assert.equal(loginBody.data.admin.role, "super_admin");
    assert.ok(loginBody.data.token);
    const setCookieHeader = loginRes.headers.get("set-cookie") ?? "";
    assert.ok(setCookieHeader.includes("moffin_admin_token="));

    const updatedSuper = await prisma.adminAccount.findUniqueOrThrow({
      where: { id: superAdmin.id },
    });
    createdSupabaseUserId = updatedSuper.supabaseUserId;
    assert.ok(createdSupabaseUserId, "Supabase user ID should be synced");

    const adminToken = loginBody.data.token;

    // 7. Role enforcement: non-superadmin local token blocked on SuperAdmin endpoints
    const staffToken = jwt.sign(
      { id: staffAdmin.id, role: "admin", email: staffEmail },
      env.jwtSecret,
      { expiresIn: "1h" }
    );
    const staffMeRes = await fetch(`${baseUrl}/api/admin/me`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(staffMeRes.status, 403);

    // 8. SuperAdmin token accesses /me & /dashboard-summary
    const [meRes, dashRes] = await Promise.all([
      fetch(`${baseUrl}/api/admin/me`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      fetch(`${baseUrl}/api/admin/dashboard-summary`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    ]);
    assert.equal(meRes.status, 200);
    assert.equal(dashRes.status, 200);
    const dashBody = (await dashRes.json()) as {
      data: { timeline: unknown[]; vendors: { total: number } };
    };
    assert.equal(dashBody.data.timeline.length, 14);

    // 9. Client register, login, profile, bank accounts, wallets (Cloudinary upload optional check omitted / tested via bank + JSON wallet)
    const regClientRes = await fetch(`${baseUrl}/api/client/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Integration",
        lastName: "Client",
        email: clientEmail,
        password: clientPass,
        mobile: clientMobile,
        businessType: "Fintech",
        telegramIds: "@client_ops",
      }),
    });
    const regClientBody = (await regClientRes.json()) as {
      success: boolean;
      data: { token: string; client: { id: string } };
    };
    assert.equal(regClientRes.status, 201);
    createdClientId = regClientBody.data.client.id;
    const clientToken = regClientBody.data.token;

    const clientLoginRes = await fetch(`${baseUrl}/api/auth/client/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: clientEmail, password: clientPass }),
    });
    assert.equal(clientLoginRes.status, 200);

    // Add client bank account & wallet
    const bankRes = await fetch(`${baseUrl}/api/client/bank-accounts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${clientToken}`,
      },
      body: JSON.stringify({
        bankName: "HDFC Bank",
        accountNumber: "50100999888777",
        ifscCode: "HDFC0001234",
        accountHolderName: "Integration Client",
      }),
    });
    const bankBody = (await bankRes.json()) as {
      data: { bankAccount: { id: string } };
    };
    assert.equal(bankRes.status, 201);

    // Wallet QR upload test
    const walletForm = new FormData();
    walletForm.append("walletName", "PhonePe");
    walletForm.append("walletId", `client${ts}@ybl`);
    walletForm.append(
      "qrCode",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "qr.png"
    );
    const walletRes = await fetch(`${baseUrl}/api/client/wallets`, {
      method: "POST",
      headers: { Authorization: `Bearer ${clientToken}` },
      body: walletForm,
    });
    assert.equal(walletRes.status, 201);

    // 10. Credit balance & complete full Client Withdrawal -> Admin payment proof -> Client approval -> Profit analytics
    await prisma.clientAccount.update({
      where: { id: createdClientId },
      data: { balance: 100000 },
    });

    const cwCreateRes = await fetch(`${baseUrl}/api/client/withdrawals`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${clientToken}`,
      },
      body: JSON.stringify({
        amount: 50000,
        destinationType: "bank",
        selectedAccountId: bankBody.data.bankAccount.id,
        notes: "Test settlement",
      }),
    });
    const cwCreateBody = (await cwCreateRes.json()) as {
      data: { withdrawal: { id: string } };
    };
    assert.equal(cwCreateRes.status, 201);
    const cwId = cwCreateBody.data.withdrawal.id;

    // Admin sends payment with 2% commission
    const cwSendForm = new FormData();
    cwSendForm.append("adminCommissionPercentage", "2");
    cwSendForm.append("vendorCommissionDeducted", "500");
    cwSendForm.append("transactionId", `UTR-TEST-${ts}`);
    cwSendForm.append(
      "paymentProof",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "proof.png"
    );
    const cwSendRes = await fetch(
      `${baseUrl}/api/admin/client-withdrawals/${cwId}/send-payment`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
        body: cwSendForm,
      }
    );
    assert.equal(cwSendRes.status, 200);

    // Client approves withdrawal -> deducts ₹50,000, records ₹1,000 admin commission profit
    const cwApproveRes = await fetch(
      `${baseUrl}/api/client/withdrawals/${cwId}/approve`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${clientToken}` },
      }
    );
    const cwApproveBody = (await cwApproveRes.json()) as {
      data: { receipt: { netAmountReceived: number; balanceAfter: number } };
    };
    assert.equal(cwApproveRes.status, 200);
    assert.equal(cwApproveBody.data.receipt.netAmountReceived, 48500);
    assert.equal(cwApproveBody.data.receipt.balanceAfter, 50000);

    // Admin inspects clients stats, status toggle, profits, and enriched audit logs
    const [statsRes, clientsRes, statusRes, profitsRes, logsRes] =
      await Promise.all([
        fetch(`${baseUrl}/api/admin/clients/stats`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
        fetch(
          `${baseUrl}/api/admin/clients?search=${encodeURIComponent(clientEmail)}`,
          {
            headers: { Authorization: `Bearer ${adminToken}` },
          }
        ),
        fetch(`${baseUrl}/api/admin/clients/${createdClientId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ status: "inactive", reason: "Integration check" }),
        }),
        fetch(`${baseUrl}/api/admin/profits?clientId=${createdClientId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
        fetch(`${baseUrl}/api/admin/audit-logs?limit=20`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      ]);

    assert.equal(statsRes.status, 200);
    assert.equal(clientsRes.status, 200);
    assert.equal(statusRes.status, 200);
    assert.equal(profitsRes.status, 200);
    assert.equal(logsRes.status, 200);

    const profitsBody = (await profitsRes.json()) as {
      data: { summary: { totalRealizedProfit: number } };
    };
    assert.equal(profitsBody.data.summary.totalRealizedProfit, 1000);

    // 11. Deactivating SuperAdmin immediately invalidates token on next request
    await prisma.adminAccount.update({
      where: { id: superAdmin.id },
      data: { isActive: false },
    });
    const revokedRes = await fetch(`${baseUrl}/api/admin/me`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(revokedRes.status, 403);

    console.log("ALL ADMIN & CLIENT INTEGRATION CHECKS PASSED");
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }

    if (createdClientId) {
      await prisma.auditLog
        .deleteMany({
          where: {
            OR: [
              { actor: createdClientId },
              { targetId: createdClientId },
            ],
          },
        })
        .catch(() => {});
      await prisma.clientAccount
        .deleteMany({ where: { id: createdClientId } })
        .catch(() => {});
    }

    const adminCleanupIds = [createdSuperAdminId, createdStaffAdminId].filter(
      (id): id is string => Boolean(id)
    );
    if (adminCleanupIds.length > 0) {
      await prisma.auditLog
        .deleteMany({
          where: {
            OR: [
              { actor: { in: adminCleanupIds } },
              { targetId: { in: adminCleanupIds } },
            ],
          },
        })
        .catch(() => {});
      await prisma.adminAccount
        .deleteMany({ where: { id: { in: adminCleanupIds } } })
        .catch(() => {});
    }

    if (createdSupabaseUserId) {
      await getSupabaseAdminClient()
        .auth.admin.deleteUser(createdSupabaseUserId)
        .catch(() => {});
    }

    await disconnectDatabase();
  }
};

void runAdminAndClientTests();

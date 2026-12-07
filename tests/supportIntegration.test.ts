import assert from "node:assert/strict";
import http from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { io as createSocketClient, type Socket } from "socket.io-client";
import app from "../src/app.js";
import { disconnectDatabase, prisma } from "../src/config/database.js";
import { env } from "../src/config/env.js";
import { closeSocketServer, initSocketServer } from "../src/realtime/socketServer.js";
import { initSupportSocketBridge } from "../src/realtime/supportSocketBridge.js";
import { seedSupportDefaults } from "../src/services/supportSeed.service.js";
import * as supportStaffAdmin from "../src/services/supportStaffAdmin.service.js";
import * as financialAudit from "../src/services/financialAudit.service.js";
import * as supportConversation from "../src/services/supportConversation.service.js";
import { ALL_SUPPORT_PERMISSION_KEYS } from "../src/constants/supportRbac.js";

const runTag = `test_${Date.now().toString(36)}`;
const createdStaffIds: string[] = [];
const createdClientIds: string[] = [];
const createdVendorIds: string[] = [];
const createdReconIds: string[] = [];
const createdTicketIds: string[] = [];

const httpJson = async <T = unknown>(
  baseUrl: string,
  path: string,
  opts: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; json: { success?: boolean; message?: string; data?: T } }> => {
  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? "GET",
    headers: {
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    data?: T;
  };
  return { status: res.status, json };
};

const connectSocket = (baseUrl: string, token: string): Promise<Socket> =>
  new Promise((resolve, reject) => {
    const s = createSocketClient(baseUrl, {
      transports: ["websocket"],
      auth: { token },
      reconnection: false,
    });
    const timer = setTimeout(() => {
      s.disconnect();
      reject(new Error("Socket connect timeout"));
    }, 8000);
    s.on("connect", () => {
      clearTimeout(timer);
      resolve(s);
    });
    s.on("connect_error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

async function main() {
  console.log(`\n[Support Integration Test] Starting run (${runTag})...`);
  await seedSupportDefaults();

  const server = http.createServer(app);
  initSocketServer(server);
  initSupportSocketBridge();

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind ephemeral HTTP port.");
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  let staffSocket: Socket | null = null;
  let customerSocket: Socket | null = null;

  try {
    // 1. Verify Catalog Seed (Departments, Roles, 36 Permissions, SLAs)
    const catalog = await supportStaffAdmin.getRbacCatalog();
    assert.ok(catalog.departments.length >= 4, "Expected at least 4 support departments");
    assert.ok(catalog.roles.length >= 4, "Expected at least 4 support roles");
    assert.equal(catalog.permissions.length, 36, "Expected 36 granular support permissions");
    console.log("  ✓ Seeded 4 departments, 4 roles, and 36 permissions");

    const superAdmin = await prisma.adminAccount.findFirst({
      where: { role: "super_admin" },
    });
    const superAdminId = superAdmin?.id ?? "00000000-0000-0000-0000-000000000001";

    // 2. Provision Staff A (Review + Customer Chat + Internal Notes) & Staff B (Execute Payments + Reconcile)
    const staffARes = await supportStaffAdmin.createSupportStaff(superAdminId, {
      name: `Staff A ${runTag}`,
      email: `staff_a_${runTag}@example.com`,
      staffCode: `STFA-${runTag.slice(-4).toUpperCase()}`,
      password: "Password@123",
      departmentId: catalog.departments[0]?.id,
      permissionKeys: [
        "customer.view_profile",
        "customer.view_complaints",
        "customer.reply",
        "customer.live_chat",
        "tickets.view_all",
        "tickets.manage_assigned",
        "tickets.add_internal_notes",
        "tickets.change_status",
        "financial.view_requests",
        "financial.review_requests",
      ],
      mfaEnabled: false,
    });
    const staffAId = staffARes.staff.id;
    createdStaffIds.push(staffAId);

    const staffBRes = await supportStaffAdmin.createSupportStaff(superAdminId, {
      name: `Staff B ${runTag}`,
      email: `staff_b_${runTag}@example.com`,
      staffCode: `STFB-${runTag.slice(-4).toUpperCase()}`,
      password: "Password@123",
      departmentId: catalog.departments[2]?.id ?? catalog.departments[0]?.id,
      permissionKeys: [
        "financial.view_requests",
        "financial.review_requests",
        "financial.execute_payments",
        "financial.reconcile_payments",
      ],
      mfaEnabled: false,
    });
    const staffBId = staffBRes.staff.id;
    createdStaffIds.push(staffBId);

    // 3. HTTP Support Staff Login & Me
    const loginA = await httpJson<{ token: string; requiresOtp: boolean }>(
      baseUrl,
      "/api/support/auth/login",
      {
        method: "POST",
        body: { email: `staff_a_${runTag}@example.com`, password: "Password@123" },
      }
    );
    assert.equal(loginA.status, 200);
    assert.equal(loginA.json.data?.requiresOtp, false);
    const tokenA = loginA.json.data?.token || "";
    assert.ok(tokenA.length > 20, "Staff A JWT must be issued");

    const loginB = await httpJson<{ token: string }>(
      baseUrl,
      "/api/support/auth/login",
      {
        method: "POST",
        body: { email: `staff_b_${runTag}@example.com`, password: "Password@123" },
      }
    );
    assert.equal(loginB.status, 200);
    const tokenB = loginB.json.data?.token || "";

    // Verify Support Staff is strictly blocked from SuperAdmin routes
    const adminProbe = await httpJson(baseUrl, "/api/admin/support/overview", {
      token: tokenA,
    });
    assert.ok(
      adminProbe.status === 401 || adminProbe.status === 403,
      `Support staff must NEVER access /api/admin/support/* (got ${adminProbe.status})`
    );
    console.log("  ✓ Support staff login + strict /api/admin/support isolation verified");

    // 4. Create Synthetic Customer & Vendor + JWTs
    const pwHash = await bcrypt.hash("TestPass@123", 10);
    const customer = await prisma.clientAccount.create({
      data: {
        firstName: "Alice",
        lastName: runTag,
        email: `client_${runTag}@example.com`,
        mobile: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`,
        passwordHash: pwHash,
        isVerified: true,
        isActive: true,
      },
    });
    createdClientIds.push(customer.id);

    const vendor = await prisma.vendor.create({
      data: {
        firstName: "Vikram",
        lastName: runTag,
        email: `vendor_${runTag}@example.com`,
        mobileNumber: `+9197${Math.floor(10000000 + Math.random() * 89999999)}`,
        passwordHash: pwHash,
        verificationStatus: "approved",
        isEmailVerified: true,
        isActive: true,
      },
    });
    createdVendorIds.push(vendor.id);

    const customerToken = jwt.sign(
      { id: customer.id, email: customer.email, role: "client" },
      env.jwtSecret,
      { expiresIn: "1h" }
    );
    const vendorToken = jwt.sign(
      { id: vendor.id, email: vendor.email, role: "vendor" },
      env.jwtSecret,
      { expiresIn: "1h" }
    );

    // 5. Financial Separation of Duties & Two-Person Workflow
    const fakeEntityId = crypto.randomUUID();
    const recon = await prisma.paymentReconciliation.create({
      data: {
        entityType: "VENDOR_WITHDRAWAL",
        entityId: fakeEntityId,
        referenceCode: `WTH-${runTag.toUpperCase()}`,
        vendorId: vendor.id,
        financialStatus: "REQUESTED",
        requestedAmount: 50000,
      },
    });
    createdReconIds.push(recon.id);

    // Staff A cannot execute payments (missing financial.execute_payments)
    const execDeniedPerm = await httpJson(
      baseUrl,
      `/api/support/financial/requests/${recon.id}/execute`,
      {
        method: "POST",
        token: tokenA,
        body: { transactionReference: `UTR-${runTag}` },
      }
    );
    assert.equal(execDeniedPerm.status, 403, "Staff A without execute_payments must get 403");

    // Staff B reviews/approves first...
    const revB = await httpJson(
      baseUrl,
      `/api/support/financial/requests/${recon.id}/review`,
      {
        method: "POST",
        token: tokenB,
        body: { decision: "APPROVED", approvedAmount: 50000, notes: "KYC verified" },
      }
    );
    assert.equal(revB.status, 200);

    // ...then Staff B CANNOT self-execute the SAME request they reviewed!
    const selfExecBlocked = await httpJson(
      baseUrl,
      `/api/support/financial/requests/${recon.id}/execute`,
      {
        method: "POST",
        token: tokenB,
        body: { transactionReference: `UTR-SELF-${runTag}`, executedAmount: 50000 },
      }
    );
    assert.equal(
      selfExecBlocked.status,
      403,
      "Reviewer must be blocked from self-executing the same payment"
    );

    // Reset reviewer to Staff A directly so Staff B (second person) executes!
    await prisma.paymentReconciliation.update({
      where: { id: recon.id },
      data: {
        reviewedByActorId: staffAId,
        reviewedByRole: "support_staff",
      },
    });

    const execB = await httpJson(
      baseUrl,
      `/api/support/financial/requests/${recon.id}/execute`,
      {
        method: "POST",
        token: tokenB,
        body: {
          transactionReference: `UTR-OK-${runTag}`,
          executedAmount: 50000,
          paymentMethod: "IMPS",
        },
      }
    );
    assert.equal(execB.status, 200, "Second person Staff B should execute successfully");

    // Support staff cannot unilaterally confirm vendor receipt
    const staffConfirmBlocked = await httpJson(
      baseUrl,
      `/api/support/financial/requests/${recon.id}/confirm-receipt`,
      {
        method: "POST",
        token: tokenA,
        body: { confirmed: true },
      }
    );
    assert.equal(
      staffConfirmBlocked.status,
      403,
      "Support staff must NEVER confirm receipt on vendor behalf"
    );

    // Vendor confirms receipt
    const vendorConfirm = await httpJson(
      baseUrl,
      `/api/support/financial/requests/${recon.id}/confirm-receipt`,
      {
        method: "POST",
        token: vendorToken,
        body: { confirmed: true, notes: "Credited in bank account" },
      }
    );
    assert.equal(vendorConfirm.status, 200);

    // SuperAdmin reconciles
    const reconciled = await financialAudit.reconcileFinancialPayment(
      {
        kind: "super_admin",
        id: superAdminId,
        name: "Super Admin",
        email: superAdmin?.email || "superadmin@mofinn.com",
        permissions: new Set(ALL_SUPPORT_PERMISSION_KEYS),
      },
      recon.id,
      { outcome: "RECONCILIATION_COMPLETE", notes: "Matched UTR and vendor confirmation" }
    );
    assert.equal(reconciled.reconciliation.financialStatus, "RECONCILIATION_COMPLETE");
    assert.ok(reconciled.timeline.length >= 4, "Expected immutable FinancialAuditLog entries");
    console.log("  ✓ Two-person financial duty separation, recipient confirmation, and reconciliation verified");

    // 6. Customer Complaint Creation + Conversation + Socket.IO Dedupe & Internal Note Isolation
    const ticketCreate = await httpJson<{
      ticket: { id: string; ticketNumber: string; conversation: { id: string } };
    }>(baseUrl, "/api/support/tickets", {
      method: "POST",
      token: customerToken,
      body: {
        category: "PAYMENT_ISSUE",
        title: `Test Payment Complaint ${runTag}`,
        description: "Debited from bank but transaction stayed pending.",
      },
    });
    assert.equal(ticketCreate.status, 201);
    const ticketId = ticketCreate.json.data!.ticket.id;
    const convId = ticketCreate.json.data!.ticket.conversation.id;
    createdTicketIds.push(ticketId);

    // Customer joins socket & Staff A joins socket
    customerSocket = await connectSocket(baseUrl, customerToken);
    staffSocket = await connectSocket(baseUrl, tokenA);

    await new Promise<void>((resolve) => {
      customerSocket!.emit("join_conversation", { conversationId: convId }, () => resolve());
    });
    await new Promise<void>((resolve) => {
      staffSocket!.emit("join_conversation", { conversationId: convId }, () => resolve());
    });

    const receivedByCustomer: Array<{ body?: string; isInternal?: boolean }> = [];
    customerSocket.on("new_message", (payload: { message?: { body?: string; isInternal?: boolean } }) => {
      if (payload?.message) receivedByCustomer.push(payload.message);
    });

    // Send duplicate clientMessageId twice from Customer socket
    const dedupeKey = `cmsg-${runTag}`;
    await new Promise<void>((resolve) => {
      customerSocket!.emit(
        "send_message",
        { conversationId: convId, body: "Hello support!", clientMessageId: dedupeKey },
        (ack: { ok?: boolean }) => {
          assert.equal(ack?.ok, true);
          resolve();
        }
      );
    });
    await new Promise<void>((resolve) => {
      customerSocket!.emit(
        "send_message",
        { conversationId: convId, body: "Hello support!", clientMessageId: dedupeKey },
        (ack: { ok?: boolean; deduplicated?: boolean }) => {
          assert.equal(ack?.ok, true);
          resolve();
        }
      );
    });

    // Staff A sends an internal-only note via socket
    await new Promise<void>((resolve) => {
      staffSocket!.emit(
        "send_message",
        {
          conversationId: convId,
          body: "INTERNAL_SECRET_FRAUD_CHECK",
          clientMessageId: `int-${runTag}`,
          isInternal: true,
        },
        (ack: { ok?: boolean }) => {
          assert.equal(ack?.ok, true);
          resolve();
        }
      );
    });

    await new Promise((r) => setTimeout(r, 400));

    // Customer socket MUST NOT receive internal note
    assert.equal(
      receivedByCustomer.some((m) => m.body?.includes("INTERNAL_SECRET_FRAUD_CHECK") || m.isInternal),
      false,
      "Customer socket must NEVER receive staff internal notes"
    );

    // DB check: only 1 message saved for dedupeKey + Customer REST call filters out internal notes
    const custMsgsRes = await supportConversation.getConversationMessagesAndContext(
      {
        kind: "client",
        id: customer.id,
        name: "Alice",
        email: customer.email,
      },
      convId,
      {}
    );
    const matchingMsgs = custMsgsRes.messages.filter((m) => m.body === "Hello support!");
    assert.equal(matchingMsgs.length, 1, "clientMessageId deduplication must prevent duplicate rows");
    assert.equal(
      custMsgsRes.messages.some((m) => m.isInternal),
      false,
      "Customer conversation fetch must never expose internal staff notes"
    );
    console.log("  ✓ Socket.IO deduplication + internal staff note isolation verified");

    // 7. Staff Suspension Kill-Switch disconnects socket & revokes HTTP immediately
    const disconnectPromise = new Promise<void>((resolve) => {
      staffSocket!.on("disconnect", () => resolve());
    });
    await supportStaffAdmin.updateSupportStaffStatus(staffAId, superAdminId, {
      status: "SUSPENDED",
      reason: "Automated security suspension test",
    });
    await Promise.race([
      disconnectPromise,
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error("Staff socket did not disconnect on suspension")), 4000)
      ),
    ]);

    const afterSuspend = await httpJson(baseUrl, "/api/support/auth/me", {
      token: tokenA,
    });
    assert.equal(
      afterSuspend.status,
      403,
      "Suspended staff token must be rejected with 403 immediately"
    );
    console.log("  ✓ Immediate socket disconnect & HTTP 403 revocation on suspension verified");
    console.log("\n[Support Integration Test] ALL ASSERTIONS PASSED SUCCESSFULLY.\n");
  } finally {
    staffSocket?.disconnect();
    customerSocket?.disconnect();
    await closeSocketServer();
    await new Promise<void>((resolve) => server.close(() => resolve()));

    // Clean teardown in dependency order
    if (createdTicketIds.length > 0) {
      await prisma.supportAttachmentAccessLog.deleteMany({
        where: { attachment: { ticketId: { in: createdTicketIds } } },
      }).catch(() => undefined);
      await prisma.supportAttachment.deleteMany({
        where: { ticketId: { in: createdTicketIds } },
      }).catch(() => undefined);
      await prisma.supportMessage.deleteMany({
        where: { conversation: { ticketId: { in: createdTicketIds } } },
      }).catch(() => undefined);
      await prisma.supportConversation.deleteMany({
        where: { ticketId: { in: createdTicketIds } },
      }).catch(() => undefined);
      await prisma.supportTicketHistory.deleteMany({
        where: { ticketId: { in: createdTicketIds } },
      }).catch(() => undefined);
      await prisma.supportInternalNote.deleteMany({
        where: { ticketId: { in: createdTicketIds } },
      }).catch(() => undefined);
      await prisma.supportEscalation.deleteMany({
        where: { ticketId: { in: createdTicketIds } },
      }).catch(() => undefined);
      await prisma.supportTicket.deleteMany({
        where: { id: { in: createdTicketIds } },
      }).catch(() => undefined);
    }

    if (createdReconIds.length > 0) {
      await prisma.financialAuditLog.deleteMany({
        where: {
          referenceCode: `WTH-${runTag.toUpperCase()}`,
        },
      }).catch(() => undefined);
      await prisma.paymentReconciliation.deleteMany({
        where: { id: { in: createdReconIds } },
      }).catch(() => undefined);
    }

    if (createdStaffIds.length > 0) {
      await prisma.supportNotification.deleteMany({
        where: { staffId: { in: createdStaffIds } },
      }).catch(() => undefined);
      await prisma.supportStaffPermission.deleteMany({
        where: { staffId: { in: createdStaffIds } },
      }).catch(() => undefined);
      await prisma.supportStaff.deleteMany({
        where: { id: { in: createdStaffIds } },
      }).catch(() => undefined);
    }

    if (createdVendorIds.length > 0) {
      await prisma.vendorActivityLog.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      }).catch(() => undefined);
      await prisma.supportNotification.deleteMany({
        where: { vendorId: { in: createdVendorIds } },
      }).catch(() => undefined);
      await prisma.vendor.deleteMany({
        where: { id: { in: createdVendorIds } },
      }).catch(() => undefined);
    }

    if (createdClientIds.length > 0) {
      await prisma.supportNotification.deleteMany({
        where: { clientId: { in: createdClientIds } },
      }).catch(() => undefined);
      await prisma.clientAccount.deleteMany({
        where: { id: { in: createdClientIds } },
      }).catch(() => undefined);
    }

    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { targetId: { in: createdStaffIds } },
          { targetId: { in: createdTicketIds } },
        ],
      },
    }).catch(() => undefined);

    await disconnectDatabase();
  }
}

main().catch((err) => {
  console.error("\n[Support Integration Test] FAILED:", err);
  process.exit(1);
});

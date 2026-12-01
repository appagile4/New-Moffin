import assert from "node:assert/strict";
import crypto from "node:crypto";
import http, { type Server } from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { io as createSocketClient, type Socket } from "socket.io-client";
import app from "../src/app.js";
import {
  disconnectDatabase,
  prisma,
  verifyDatabaseConnection,
} from "../src/config/database.js";
import { env } from "../src/config/env.js";
import {
  closeSocketServer,
  emitRealtimeEvent,
  initSocketServer,
} from "../src/realtime/socketServer.js";

const waitForEvent = <T = Record<string, unknown>>(
  socket: Socket,
  eventName: string,
  timeoutMs = 10000
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const onError = (err: Error) => {
      cleanup();
      reject(new Error(`Socket error while waiting for "${eventName}": ${err.message}`));
    };
    const onDisconnect = (reason: string) => {
      cleanup();
      reject(new Error(`Socket disconnected ("${reason}") while waiting for "${eventName}"`));
    };
    const onEvent = (payload: T) => {
      cleanup();
      resolve(payload);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for event "${eventName}"`));
    }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      socket.off("connect_error", onError);
      socket.off("disconnect", onDisconnect);
      socket.off(eventName, onEvent);
    };
    socket.on("connect_error", onError);
    socket.on("disconnect", onDisconnect);
    socket.on(eventName, onEvent);
  });

const waitForConnectError = (socket: Socket, timeoutMs = 4000): Promise<Error> =>
  new Promise<Error>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Timed out expecting connect_error"));
    }, timeoutMs);
    socket.once("connect", () => {
      clearTimeout(timer);
      reject(new Error("Socket unexpectedly connected without valid credentials"));
    });
    socket.once("connect_error", (err) => {
      clearTimeout(timer);
      resolve(err);
    });
  });

const runSocketRealtimeTests = async (): Promise<void> => {
  const createdVendorIds: string[] = [];
  const createdDestIds: string[] = [];
  let httpServer: Server | null = null;
  const openSockets: Socket[] = [];

  try {
    await verifyDatabaseConnection();
    httpServer = http.createServer(app);
    initSocketServer(httpServer);

    await new Promise<void>((resolve) => {
      httpServer?.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = httpServer.address();
    assert.ok(addr && typeof addr === "object");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. Reject unauthenticated socket connection
    const unauthSocket = createSocketClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
    });
    openSockets.push(unauthSocket);
    const unauthErr = await waitForConnectError(unauthSocket);
    assert.match(unauthErr.message, /Authentication token required/i);
    unauthSocket.disconnect();

    // 2. Reject intermediate OTP challenge token
    const otpChallengeToken = jwt.sign(
      { id: crypto.randomUUID(), role: "super_admin", purpose: "superadmin_otp_challenge" },
      env.jwtSecret,
      { expiresIn: "10m" }
    );
    const challengeSocket = createSocketClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
      auth: { token: otpChallengeToken },
    });
    openSockets.push(challengeSocket);
    const challengeErr = await waitForConnectError(challengeSocket);
    assert.match(challengeErr.message, /OTP verification pending/i);
    challengeSocket.disconnect();

    // 3. Connect SuperAdmin via HttpOnly-style cookie handshake (same path used by Webiste reload)
    const superAdminToken = jwt.sign(
      { id: crypto.randomUUID(), role: "super_admin", email: "rt-admin@moffin.test" },
      env.jwtSecret,
      { expiresIn: "1h" }
    );
    const adminCookieSocket = createSocketClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
      autoConnect: false,
      extraHeaders: {
        Cookie: `moffin_admin_token=${encodeURIComponent(superAdminToken)}`,
      },
    });
    openSockets.push(adminCookieSocket);
    const adminReadyPromise = waitForEvent<{ kind: string; role: string }>(
      adminCookieSocket,
      "socket:ready"
    );
    adminCookieSocket.connect();
    const adminReady = await adminReadyPromise;
    assert.equal(adminReady.kind, "admin");
    assert.equal(adminReady.role, "super_admin");
    console.log("  [3/6] Admin cookie handshake + socket:ready OK");

    // 4. Create two verified active vendors to verify private vendor room isolation
    const ts = Date.now();
    const passwordHash = await bcrypt.hash("SocketPass@123", 10);
    const vendorA = await prisma.vendor.create({
      data: {
        firstName: "SocketA",
        lastName: "Vendor",
        email: `socket_a_${ts}@example.com`,
        mobileNumber: `+9198${String(ts).slice(-8)}`,
        localMobileNumber: `98${String(ts).slice(-8)}`,
        countryIso: "IN",
        countryCode: "+91",
        countryName: "India",
        passwordHash,
        isEmailVerified: true,
        isActive: true,
        verificationStatus: "approved",
      },
    });
    const vendorB = await prisma.vendor.create({
      data: {
        firstName: "SocketB",
        lastName: "Vendor",
        email: `socket_b_${ts}@example.com`,
        mobileNumber: `+9197${String(ts).slice(-8)}`,
        localMobileNumber: `97${String(ts).slice(-8)}`,
        countryIso: "IN",
        countryCode: "+91",
        countryName: "India",
        passwordHash,
        isEmailVerified: true,
        isActive: true,
        verificationStatus: "approved",
      },
    });
    createdVendorIds.push(vendorA.id, vendorB.id);

    const tokenA = jwt.sign(
      { id: vendorA.id, role: "vendor", email: vendorA.email },
      env.jwtSecret,
      { expiresIn: "1h" }
    );
    const tokenB = jwt.sign(
      { id: vendorB.id, role: "vendor", email: vendorB.email },
      env.jwtSecret,
      { expiresIn: "1h" }
    );

    const vendorSocketA = createSocketClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
      autoConnect: false,
      auth: { token: tokenA },
    });
    const vendorSocketB = createSocketClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
      autoConnect: false,
      auth: { token: tokenB },
    });
    openSockets.push(vendorSocketA, vendorSocketB);

    const readyAPromise = waitForEvent<{ kind: string; id: string }>(
      vendorSocketA,
      "socket:ready"
    );
    const readyBPromise = waitForEvent<{ kind: string; id: string }>(
      vendorSocketB,
      "socket:ready"
    );
    vendorSocketA.connect();
    vendorSocketB.connect();

    const [readyA, readyB] = await Promise.all([readyAPromise, readyBPromise]);
    assert.equal(readyA.kind, "vendor");
    assert.equal(readyA.id, vendorA.id);
    assert.equal(readyB.id, vendorB.id);
    console.log("  [4/6] Vendor sockets A & B connected OK");

    // 5. Verify scoped vendor emission reaches Vendor A & Admin ONLY (not Vendor B)
    let vendorBReceivedPrivateTopup = false;
    vendorSocketB.once("topup:updated", () => {
      vendorBReceivedPrivateTopup = true;
    });

    const vendorTopupPromise = waitForEvent<{ action: string; vendorId?: string }>(
      vendorSocketA,
      "topup:updated"
    );
    const adminTopupPromise = waitForEvent<{ action: string }>(
      adminCookieSocket,
      "topup:updated"
    );

    emitRealtimeEvent({
      event: "topup:updated",
      vendorId: vendorA.id,
      payload: {
        action: "admin_responded",
        topUpId: "TOP-RT-TEST",
      },
    });

    const [vPayload, aPayload] = await Promise.all([
      vendorTopupPromise,
      adminTopupPromise,
    ]);
    assert.equal(vPayload.action, "admin_responded");
    assert.equal(vPayload.vendorId, vendorA.id);
    assert.equal(aPayload.action, "admin_responded");

    await new Promise((r) => setTimeout(r, 150));
    assert.equal(vendorBReceivedPrivateTopup, false);

    // 6. Verify HTTP API mutation triggers live Socket.IO broadcasts to Admin + Vendors
    const destVendorPromise = waitForEvent<{ action: string; destinationId?: string }>(
      vendorSocketA,
      "destination:updated"
    );
    const destAdminPromise = waitForEvent<{ action: string; destinationId?: string }>(
      adminCookieSocket,
      "destination:updated"
    );

    const createRes = await fetch(`${baseUrl}/api/admin/payment-destinations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        type: "bank",
        name: `Socket Live Bank ${ts}`,
        bankName: "HDFC Bank",
        accountNumber: `502000${String(ts).slice(-6)}`,
        ifscCode: "HDFC0001234",
        accountHolderName: "Moffin Live Test",
        countryIso: "IN",
        countryName: "India",
      }),
    });
    assert.equal(createRes.status, 201);
    const createJson = (await createRes.json()) as {
      data: { destination: { id: string } };
    };
    const destId = createJson.data.destination.id;
    createdDestIds.push(destId);

    const [destVendorEvent, destAdminEvent] = await Promise.all([
      destVendorPromise,
      destAdminPromise,
    ]);
    assert.equal(destVendorEvent.action, "created");
    assert.equal(destVendorEvent.destinationId, destId);
    assert.equal(destAdminEvent.action, "created");
    assert.equal(destAdminEvent.destinationId, destId);

    console.log("ALL SOCKET.IO REALTIME INTEGRATION CHECKS PASSED.");
  } finally {
    for (const s of openSockets) {
      try {
        s.removeAllListeners();
        s.disconnect();
      } catch {
        // ignore cleanup error
      }
    }
    await closeSocketServer();
    if (httpServer && httpServer.listening) {
      await new Promise<void>((resolve) => httpServer?.close(() => resolve()));
    }
    if (createdDestIds.length > 0) {
      await prisma.paymentDestination.deleteMany({
        where: { id: { in: createdDestIds } },
      });
    }
    if (createdVendorIds.length > 0) {
      await prisma.vendor.deleteMany({
        where: { id: { in: createdVendorIds } },
      });
    }
    await disconnectDatabase();
  }
};

void runSocketRealtimeTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("Socket.IO realtime test failed:", err);
    process.exit(1);
  });

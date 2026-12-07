import http, { type Server } from "node:http";
import os from "node:os";
import app from "./app.js";
import { getCloudinaryStatus } from "./config/cloudinary.js";
import {
  disconnectDatabase,
  verifyDatabaseConnection,
} from "./config/database.js";
import { env } from "./config/env.js";
import { getSupabaseStatus } from "./config/supabase.js";
import {
  startMonthlyTierScheduler,
  stopMonthlyTierScheduler,
} from "./jobs/monthlyTierReset.job.js";
import {
  closeSocketServer,
  initSocketServer,
} from "./realtime/socketServer.js";
import { initSupportSocketBridge } from "./realtime/supportSocketBridge.js";
import { seedSuperAdmin } from "./services/adminAuth.service.js";
import { seedSupportDefaults } from "./services/supportSeed.service.js";
import {
  startPushReceiptScheduler,
  stopPushReceiptScheduler,
} from "./services/pushNotification.service.js";
import {
  startBroadcastScheduler,
  stopBroadcastScheduler,
} from "./services/broadcastNotification.service.js";
import { seedDefaultTiers } from "./services/tier.service.js";
import { seedWebsiteCmsDefaults } from "./services/websiteCms.service.js";

let server: Server | null = null;
let isShuttingDown = false;

const shutdown = async (signal: string, exitCode = 0): Promise<void> => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\nReceived ${signal}. Starting graceful shutdown...`);

  try {
    stopMonthlyTierScheduler();
    stopPushReceiptScheduler();
    stopBroadcastScheduler();
    await closeSocketServer();
    if (server && server.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((err) => {
          if (err) return reject(err);
          resolve();
        });
      });
      console.log("HTTP server closed.");
    }
    server = null;

    await disconnectDatabase();
    console.log("Prisma database connection closed.");
    process.exit(exitCode);
  } catch (error) {
    console.error(
      "Error during graceful shutdown:",
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  }
};

const getLanIpv4Addresses = (): string[] => {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        addresses.push(entry.address);
      }
    }
  }
  return addresses;
};

const startServer = async (): Promise<void> => {
  try {
    await verifyDatabaseConnection();
    console.log("PostgreSQL connectivity verified via Prisma.");

    await seedSuperAdmin();
    await seedDefaultTiers();
    await seedWebsiteCmsDefaults();
    await seedSupportDefaults();
    initSupportSocketBridge();
    startMonthlyTierScheduler();
    startPushReceiptScheduler();
    startBroadcastScheduler();

    const supabaseStatus = getSupabaseStatus();
    const cloudinaryStatus = getCloudinaryStatus();
    console.log(
      `Integrations configured -> Supabase: ${supabaseStatus.configured}, Cloudinary: ${cloudinaryStatus.configured}`
    );

    const httpServer = http.createServer(app);
    server = httpServer;
    initSocketServer(httpServer);

    httpServer.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        console.error(
          `Port ${env.port} is already in use. Stop the existing process or change PORT in .env.`
        );
      } else {
        console.error("Server listen error:", err.message);
      }
      void shutdown("SERVER_ERROR", 1);
    });

    // Omit explicit "0.0.0.0" host so Node binds dual-stack ("::" + IPv4),
    // allowing localhost (::1 / 127.0.0.1) as well as laptop LAN IPs.
    httpServer.listen(env.port, () => {
      const lanIps = getLanIpv4Addresses();
      console.log(
        `Moffin Main Backend listening on port ${env.port} (${env.nodeEnv})`
      );
      console.log(`  - Localhost: http://localhost:${env.port}`);
      console.log(`  - Loopback:  http://127.0.0.1:${env.port}`);
      for (const ip of lanIps) {
        console.log(`  - Network:   http://${ip}:${env.port}`);
      }
    });
  } catch (error) {
    console.error(
      "Failed to start Moffin Main Backend:",
      error instanceof Error ? error.message : error
    );
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  }
};

process.on("SIGINT", () => {
  void shutdown("SIGINT", 0);
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM", 0);
});

process.on("unhandledRejection", (reason) => {
  console.error(
    "Unhandled promise rejection:",
    reason instanceof Error ? reason.message : reason
  );
  void shutdown("UNHANDLED_REJECTION", 1);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error.message);
  void shutdown("UNCAUGHT_EXCEPTION", 1);
});

void startServer();

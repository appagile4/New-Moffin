import assert from "node:assert/strict";
import pg from "pg";
import { cloudinary, getCloudinaryStatus } from "../src/config/cloudinary.js";
import {
  disconnectDatabase,
  verifyDatabaseConnection,
} from "../src/config/database.js";
import { env } from "../src/config/env.js";
import { getSupabaseStatus } from "../src/config/supabase.js";

const runConnectionTest = async () => {
  try {
    await verifyDatabaseConnection();
    const supabaseStatus = getSupabaseStatus();
    const cloudinaryStatus = getCloudinaryStatus();

    assert.equal(supabaseStatus.configured, true, "Supabase should be configured");
    assert.equal(
      cloudinaryStatus.configured,
      true,
      "Cloudinary should be configured"
    );

    const cloudinaryPing = await cloudinary.api.ping();
    assert.equal(
      cloudinaryPing?.status,
      "ok",
      "Cloudinary API ping should respond ok"
    );

    const supabaseRes = await fetch(`${env.supabaseUrl}/auth/v1/health`, {
      headers: { apikey: env.supabaseAnonKey },
    });
    assert.ok(
      supabaseRes.ok,
      `Supabase project REST health should respond 2xx (got ${supabaseRes.status})`
    );

    let directConnected = false;
    if (env.directUrl) {
      const directPool = new pg.Pool({
        connectionString: env.directUrl,
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 10000,
      });
      try {
        await directPool.query("SELECT 1");
        directConnected = true;
      } finally {
        await directPool.end();
      }
    }

    console.log("Database & integration check passed:", {
      postgresPoolerConnected: true,
      postgresDirectConnected: directConnected,
      supabaseHttpStatus: supabaseRes.status,
      cloudinaryPingStatus: cloudinaryPing?.status,
    });
  } finally {
    await disconnectDatabase();
  }
};

runConnectionTest().catch((error) => {
  console.error(
    "Database connection test failed:",
    error instanceof Error ? error.message : error
  );
  process.exitCode = 1;
});

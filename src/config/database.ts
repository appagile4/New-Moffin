import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import pg from "pg";
import { env } from "./env.js";

const isLocalDatabase =
  env.databaseUrl.includes("localhost") ||
  env.databaseUrl.includes("127.0.0.1");

export const pgPool = new pg.Pool({
  connectionString: env.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 25000,
  ...(isLocalDatabase ? {} : { ssl: { rejectUnauthorized: false } }),
});

pgPool.on("error", (err) => {
  console.error("Unexpected PostgreSQL pool error:", err.message);
});

const adapter = new PrismaPg(pgPool);

export const prisma = new PrismaClient({
  adapter,
  log: env.nodeEnv === "development" ? ["warn", "error"] : ["error"],
});

export const verifyDatabaseConnection = async (): Promise<void> => {
  await prisma.$connect();
  await prisma.$queryRaw`SELECT 1`;
};

export const disconnectDatabase = async (): Promise<void> => {
  await prisma.$disconnect();
  await pgPool.end();
};

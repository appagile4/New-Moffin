import type { Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";

const DEFAULT_TX_OPTIONS = {
  maxWait: 15_000,
  timeout: 30_000,
} as const;

export const runTransaction = <T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  db?: Prisma.TransactionClient | typeof prisma
): Promise<T> => {
  if (db && !("$transaction" in db)) {
    return fn(db);
  }
  return prisma.$transaction(fn, DEFAULT_TX_OPTIONS);
};

import type { AuditActorRole, Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";

export interface LogAuditActionInput {
  actor: string;
  actorRole?: AuditActorRole;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  db?: Prisma.TransactionClient;
}

export const logAction = async ({
  actor,
  actorRole = "system",
  action,
  targetType,
  targetId,
  metadata = {},
  ipAddress = null,
  db,
}: LogAuditActionInput): Promise<void> => {
  try {
    const client = db ?? prisma;
    await client.auditLog.create({
      data: {
        actor: String(actor || "system"),
        actorRole,
        action,
        targetType,
        targetId: String(targetId || "unknown"),
        metadata: metadata as Prisma.InputJsonValue,
        ipAddress: ipAddress || null,
      },
    });
  } catch (error) {
    console.warn(
      "[AuditLog] Non-fatal audit write skipped:",
      error instanceof Error ? error.message : error
    );
  }
};

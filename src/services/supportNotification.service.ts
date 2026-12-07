import type { Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { sendNotificationToUser } from "./pushNotification.service.js";

export interface DispatchSupportNotificationInput {
  recipientRole: "SUPPORT_STAFF" | "ADMIN" | "SUPER_ADMIN" | "VENDOR" | "CUSTOMER";
  staffId?: string | null;
  adminId?: string | null;
  vendorId?: string | null;
  clientId?: string | null;
  category: string;
  eventType: string;
  title: string;
  message: string;
  ticketId?: string | null;
  conversationId?: string | null;
  financialEntityType?: string | null;
  financialEntityId?: string | null;
  metadata?: Record<string, unknown>;
  pushToMobile?: boolean;
  db?: Prisma.TransactionClient;
}

export const createSupportNotification = async (
  input: DispatchSupportNotificationInput
): Promise<void> => {
  try {
    const db = input.db ?? prisma;
    const record = await db.supportNotification.create({
      data: {
        recipientRole: input.recipientRole,
        staffId: input.staffId ?? null,
        adminId: input.adminId ?? null,
        vendorId: input.vendorId ?? null,
        clientId: input.clientId ?? null,
        category: input.category,
        eventType: input.eventType,
        title: input.title,
        message: input.message,
        ticketId: input.ticketId ?? null,
        conversationId: input.conversationId ?? null,
        financialEntityType: input.financialEntityType ?? null,
        financialEntityId: input.financialEntityId ?? null,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });

    if (!input.db) {
      emitSupportNotificationRealtime(record);
    }

    if (input.pushToMobile && !input.db) {
      if (input.recipientRole === "VENDOR" && input.vendorId) {
        void sendNotificationToUser({
          ownerRole: "vendor",
          userId: input.vendorId,
          category: "system",
          type: input.eventType,
          title: input.title,
          body: input.message,
          screen: input.conversationId
            ? "/Screens/vendor/support-chat"
            : "/Screens/vendor/support",
          data: {
            ticketId: input.ticketId,
            conversationId: input.conversationId,
            ...input.metadata,
          },
        }).catch(() => undefined);
      } else if (input.recipientRole === "CUSTOMER" && input.clientId) {
        void sendNotificationToUser({
          ownerRole: "client",
          userId: input.clientId,
          category: "system",
          type: input.eventType,
          title: input.title,
          body: input.message,
          data: {
            ticketId: input.ticketId,
            conversationId: input.conversationId,
            ...input.metadata,
          },
        }).catch(() => undefined);
      }
    }
  } catch {
    // Non-blocking support alert creation
  }
};

const emitSupportNotificationRealtime = (record: {
  id: string;
  recipientRole: string;
  staffId: string | null;
  adminId: string | null;
  vendorId: string | null;
  clientId: string | null;
  category: string;
  eventType: string;
  title: string;
  message: string;
  ticketId: string | null;
  conversationId: string | null;
  createdAt: Date;
}) => {
  const payload = {
    notification: {
      id: record.id,
      recipientRole: record.recipientRole,
      category: record.category,
      eventType: record.eventType,
      title: record.title,
      message: record.message,
      ticketId: record.ticketId,
      conversationId: record.conversationId,
      createdAt: record.createdAt.toISOString(),
    },
  };

  if (record.staffId) {
    emitRealtimeEvent({
      event: "new_support_notification",
      payload,
      staffId: record.staffId,
      includeAdmins: false,
    });
  } else if (record.adminId) {
    emitRealtimeEvent({
      event: "new_support_notification",
      payload,
      adminId: record.adminId,
      includeAdmins: false,
    });
  } else if (record.vendorId) {
    emitRealtimeEvent({
      event: "new_support_notification",
      payload,
      vendorId: record.vendorId,
      includeAdmins: false,
    });
  } else if (record.clientId) {
    emitRealtimeEvent({
      event: "new_support_notification",
      payload,
      clientId: record.clientId,
      includeAdmins: false,
    });
  } else if (
    record.recipientRole === "SUPER_ADMIN" ||
    record.recipientRole === "ADMIN"
  ) {
    emitRealtimeEvent({
      event: "new_support_notification",
      payload,
      includeAdmins: true,
    });
  } else if (record.recipientRole === "SUPPORT_STAFF") {
    emitRealtimeEvent({
      event: "new_support_notification",
      payload,
      includeSupportStaff: true,
      includeAdmins: false,
    });
  }
};

export const notifySuperAdminsSupportEvent = async ({
  category,
  eventType,
  title,
  message,
  ticketId = null,
  conversationId = null,
  financialEntityType = null,
  financialEntityId = null,
  metadata = {},
}: {
  category: string;
  eventType: string;
  title: string;
  message: string;
  ticketId?: string | null;
  conversationId?: string | null;
  financialEntityType?: string | null;
  financialEntityId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> => {
  try {
    const admins = await prisma.adminAccount.findMany({
      where: { isActive: true, role: { in: ["super_admin", "admin"] } },
      select: { id: true, role: true },
    });

    await Promise.all(
      admins.map((admin) =>
        createSupportNotification({
          recipientRole: admin.role === "super_admin" ? "SUPER_ADMIN" : "ADMIN",
          adminId: admin.id,
          category,
          eventType,
          title,
          message,
          ticketId,
          conversationId,
          financialEntityType,
          financialEntityId,
          metadata,
        })
      )
    );
  } catch {
    // Non-blocking admin alert dispatch
  }
};

export const notifyEligibleSupportStaff = async ({
  permissionKey,
  assignedStaffId = null,
  category,
  eventType,
  title,
  message,
  ticketId = null,
  conversationId = null,
  financialEntityType = null,
  financialEntityId = null,
  metadata = {},
}: {
  permissionKey?: string;
  assignedStaffId?: string | null;
  category: string;
  eventType: string;
  title: string;
  message: string;
  ticketId?: string | null;
  conversationId?: string | null;
  financialEntityType?: string | null;
  financialEntityId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> => {
  try {
    if (assignedStaffId) {
      await createSupportNotification({
        recipientRole: "SUPPORT_STAFF",
        staffId: assignedStaffId,
        category,
        eventType,
        title,
        message,
        ticketId,
        conversationId,
        financialEntityType,
        financialEntityId,
        metadata,
      });
      return;
    }

    const activeStaff = await prisma.supportStaff.findMany({
      where: { isActive: true, status: "ACTIVE" },
      include: {
        role: {
          select: {
            isActive: true,
            permissions: {
              include: { permission: { select: { key: true } } },
            },
          },
        },
        permissions: {
          include: { permission: { select: { key: true } } },
        },
      },
      take: 30,
    });

    const targets = activeStaff.filter((staff) => {
      if (!permissionKey) return true;
      const perms = new Set<string>();
      if (staff.role?.isActive) {
        for (const rp of staff.role.permissions) {
          if (rp.permission?.key) perms.add(rp.permission.key);
        }
      }
      for (const sp of staff.permissions) {
        if (!sp.permission?.key) continue;
        if (sp.granted) perms.add(sp.permission.key);
        else perms.delete(sp.permission.key);
      }
      return perms.has(permissionKey) || perms.has("tickets.view_all");
    });

    await Promise.all(
      targets.map((staff) =>
        createSupportNotification({
          recipientRole: "SUPPORT_STAFF",
          staffId: staff.id,
          category,
          eventType,
          title,
          message,
          ticketId,
          conversationId,
          financialEntityType,
          financialEntityId,
          metadata,
        })
      )
    );
  } catch {
    // Non-blocking support alert dispatch
  }
};

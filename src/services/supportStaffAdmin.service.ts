import bcrypt from "bcryptjs";
import type { Prisma, SupportStaffStatus } from "@prisma/client";
import { prisma } from "../config/database.js";
import { ALL_SUPPORT_PERMISSION_KEYS } from "../constants/supportRbac.js";
import { AppError } from "../middleware/errorHandler.js";
import { resolveStaffEffectivePermissions } from "../middleware/supportAuthMiddleware.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import {
  disconnectSupportStaffSockets,
  emitRealtimeEvent,
} from "../realtime/socketServer.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { logAction } from "./audit.service.js";
import { seedSupportDefaults } from "./supportSeed.service.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sanitizeStaffRecord = (row: {
  id: string;
  staffCode: string;
  name: string;
  email: string;
  assignedCategories: unknown;
  status: SupportStaffStatus;
  isActive: boolean;
  mfaEnabled: boolean;
  maxConcurrentTickets: number;
  availabilityStatus: string;
  lastActiveAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  department?: { id: string; code: string; name: string } | null;
  role?: {
    id: string;
    code: string;
    name: string;
    permissions?: Array<{ permission: { key: string } }>;
  } | null;
  permissions?: Array<{
    granted: boolean;
    permission: { key: string; label?: string; category?: string };
  }>;
}) => {
  const effective = new Set<string>();
  const roleDefaults: string[] = [];
  if (row.role?.permissions) {
    for (const rp of row.role.permissions) {
      if (rp.permission?.key) {
        effective.add(rp.permission.key);
        roleDefaults.push(rp.permission.key);
      }
    }
  }
  const customGrants: string[] = [];
  const customRevokes: string[] = [];
  for (const sp of row.permissions ?? []) {
    const key = sp.permission?.key;
    if (!key) continue;
    if (sp.granted) {
      effective.add(key);
      customGrants.push(key);
    } else {
      effective.delete(key);
      customRevokes.push(key);
    }
  }

  return {
    id: row.id,
    staffCode: row.staffCode,
    name: row.name,
    email: row.email,
    department: row.department ?? null,
    role: row.role
      ? { id: row.role.id, code: row.role.code, name: row.role.name }
      : null,
    assignedCategories: Array.isArray(row.assignedCategories)
      ? row.assignedCategories
      : [],
    status: row.status,
    isActive: row.isActive,
    mfaEnabled: row.mfaEnabled,
    maxConcurrentTickets: row.maxConcurrentTickets,
    availabilityStatus: row.availabilityStatus,
    lastActiveAt: row.lastActiveAt,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    effectivePermissions: Array.from(effective).sort(),
    roleDefaultPermissions: roleDefaults.sort(),
    customGrants,
    customRevokes,
  };
};

export const getRbacCatalog = async () => {
  await seedSupportDefaults();
  const [departments, roles, permissions] = await Promise.all([
    prisma.supportDepartment.findMany({ orderBy: { name: "asc" } }),
    prisma.supportRole.findMany({
      orderBy: { name: "asc" },
      include: {
        department: { select: { id: true, code: true, name: true } },
        permissions: {
          include: {
            permission: { select: { id: true, key: true, category: true, label: true } },
          },
        },
      },
    }),
    prisma.supportPermission.findMany({
      orderBy: [{ category: "asc" }, { label: "asc" }],
    }),
  ]);
  return { departments, roles, permissions };
};

export const createSupportStaff = async (
  adminId: string,
  payload: Record<string, unknown>,
  ipAddress: string | null = null
) => {
  await seedSupportDefaults();

  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const rawStaffCode =
    typeof payload.staffCode === "string" ? payload.staffCode.trim().toUpperCase() : "";
  const staffCode =
    rawStaffCode ||
    `STF-${Date.now().toString(36).toUpperCase().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;

  if (!name || !EMAIL_REGEX.test(email)) {
    throw new AppError("Valid staff name and email address are required.", 400);
  }
  if (password.length < 8) {
    throw new AppError("Initial staff password must be at least 8 characters.", 400);
  }

  const departmentId =
    typeof payload.departmentId === "string" && isValidUuid(payload.departmentId)
      ? payload.departmentId
      : null;
  const roleId =
    typeof payload.roleId === "string" && isValidUuid(payload.roleId)
      ? payload.roleId
      : null;

  const assignedCategories = Array.isArray(payload.assignedCategories)
    ? payload.assignedCategories.map((c) => String(c).trim()).filter(Boolean)
    : [];

  const permissionKeys = Array.isArray(payload.permissionKeys)
    ? payload.permissionKeys
        .map((k) => String(k).trim())
        .filter((k) => ALL_SUPPORT_PERMISSION_KEYS.has(k))
    : [];
  const revokeKeys = Array.isArray(payload.revokeKeys)
    ? payload.revokeKeys
        .map((k) => String(k).trim())
        .filter((k) => ALL_SUPPORT_PERMISSION_KEYS.has(k))
    : [];

  const mfaEnabled = Boolean(payload.mfaEnabled);
  const maxConcurrentTickets = Math.max(
    1,
    Math.min(200, Number(payload.maxConcurrentTickets ?? 25) || 25)
  );
  const status: SupportStaffStatus =
    payload.status === "INACTIVE"
      ? "INACTIVE"
      : payload.status === "SUSPENDED"
        ? "SUSPENDED"
        : "ACTIVE";

  const [existingEmail, existingCode] = await Promise.all([
    prisma.supportStaff.findUnique({ where: { email }, select: { id: true } }),
    prisma.supportStaff.findUnique({ where: { staffCode }, select: { id: true } }),
  ]);
  if (existingEmail) {
    throw new AppError("A support staff account with this email already exists.", 409);
  }
  if (existingCode) {
    throw new AppError("Staff ID code is already assigned to another account.", 409);
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const created = await runTransaction(async (tx) => {
    const staff = await tx.supportStaff.create({
      data: {
        staffCode,
        name,
        email,
        passwordHash,
        departmentId,
        roleId,
        assignedCategories: assignedCategories as Prisma.InputJsonValue,
        status,
        isActive: status === "ACTIVE",
        mfaEnabled,
        maxConcurrentTickets,
        createdByAdminId: isValidUuid(adminId) ? adminId : null,
      },
    });

    const allKeys = [...new Set([...permissionKeys, ...revokeKeys])];
    if (allKeys.length > 0) {
      const perms = await tx.supportPermission.findMany({
        where: { key: { in: allKeys } },
        select: { id: true, key: true },
      });
      const grantSet = new Set(permissionKeys);
      const revokeSet = new Set(revokeKeys);
      const rows = perms.map((perm) => ({
        staffId: staff.id,
        permissionId: perm.id,
        granted: revokeSet.has(perm.key) ? false : grantSet.has(perm.key),
        grantedByAdminId: isValidUuid(adminId) ? adminId : null,
      }));
      if (rows.length > 0) {
        await tx.supportStaffPermission.createMany({
          data: rows,
          skipDuplicates: true,
        });
      }
    }

    await logAction({
      actor: adminId,
      actorRole: "super_admin",
      action: "SUPPORT_STAFF_CREATED",
      targetType: "SupportStaff",
      targetId: staff.id,
      metadata: {
        staffCode: staff.staffCode,
        email: staff.email,
        departmentId,
        roleId,
        permissionKeys,
        status,
      },
      ipAddress,
      db: tx,
    });

    return staff.id;
  });

  const detail = await getSupportStaffDetail(created);
  emitRealtimeEvent({
    event: "support_staff:status_updated",
    payload: { action: "created", staffId: created },
    includeAdmins: true,
  });
  return detail;
};

export const listSupportStaff = async (query: {
  page?: unknown;
  limit?: unknown;
  search?: unknown;
  departmentId?: unknown;
  status?: unknown;
}) => {
  await seedSupportDefaults();
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    25,
    100
  );

  const search =
    typeof query.search === "string" ? query.search.trim() : "";
  const departmentId =
    typeof query.departmentId === "string" && isValidUuid(query.departmentId)
      ? query.departmentId
      : undefined;
  const status =
    typeof query.status === "string" &&
    ["ACTIVE", "INACTIVE", "SUSPENDED"].includes(query.status.toUpperCase())
      ? (query.status.toUpperCase() as SupportStaffStatus)
      : undefined;

  const where: Prisma.SupportStaffWhereInput = {
    ...(departmentId ? { departmentId } : {}),
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
            { staffCode: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, staffRows] = await Promise.all([
    prisma.supportStaff.count({ where }),
    prisma.supportStaff.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        department: { select: { id: true, code: true, name: true } },
        role: {
          select: {
            id: true,
            code: true,
            name: true,
            permissions: {
              include: { permission: { select: { key: true } } },
            },
          },
        },
        permissions: {
          include: { permission: { select: { key: true } } },
        },
      },
    }),
  ]);

  const staffIds = staffRows.map((s) => s.id);
  const [ticketGroups, ratingGroups] =
    staffIds.length > 0
      ? await Promise.all([
          prisma.supportTicket.groupBy({
            by: ["assignedStaffId", "status"],
            where: { assignedStaffId: { in: staffIds }, isDeleted: false },
            _count: { _all: true },
          }),
          prisma.supportRating.groupBy({
            by: ["staffId"],
            where: { staffId: { in: staffIds } },
            _avg: { rating: true },
            _count: { _all: true },
          }),
        ])
      : [[], []];

  const statsMap = new Map<
    string,
    { assigned: number; open: number; resolved: number; escalated: number }
  >();
  for (const row of ticketGroups) {
    if (!row.assignedStaffId) continue;
    const prev = statsMap.get(row.assignedStaffId) ?? {
      assigned: 0,
      open: 0,
      resolved: 0,
      escalated: 0,
    };
    const count = row._count._all;
    prev.assigned += count;
    if (row.status === "RESOLVED" || row.status === "CLOSED") {
      prev.resolved += count;
    } else {
      prev.open += count;
      if (row.status === "ESCALATED") {
        prev.escalated += count;
      }
    }
    statsMap.set(row.assignedStaffId, prev);
  }

  const ratingMap = new Map<string, { avgRating: number; ratingCount: number }>();
  for (const r of ratingGroups) {
    if (!r.staffId) continue;
    ratingMap.set(r.staffId, {
      avgRating: Number((r._avg.rating ?? 0).toFixed(2)),
      ratingCount: r._count._all,
    });
  }

  return {
    staff: staffRows.map((row) => ({
      ...sanitizeStaffRecord(row),
      metrics: {
        ...(statsMap.get(row.id) ?? {
          assigned: 0,
          open: 0,
          resolved: 0,
          escalated: 0,
        }),
        ...(ratingMap.get(row.id) ?? { avgRating: 0, ratingCount: 0 }),
      },
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getSupportStaffDetail = async (staffId: string) => {
  const row = await prisma.supportStaff.findUnique({
    where: { id: staffId },
    include: {
      department: { select: { id: true, code: true, name: true } },
      role: {
        select: {
          id: true,
          code: true,
          name: true,
          permissions: {
            include: { permission: { select: { key: true } } },
          },
        },
      },
      permissions: {
        include: {
          permission: { select: { key: true, label: true, category: true } },
        },
      },
      assignedTickets: {
        where: { isDeleted: false },
        orderBy: { lastActivityAt: "desc" },
        take: 25,
        select: {
          id: true,
          ticketNumber: true,
          title: true,
          requesterRole: true,
          category: true,
          priority: true,
          status: true,
          isFinancialDispute: true,
          isOverdue: true,
          createdAt: true,
          resolvedAt: true,
          lastActivityAt: true,
        },
      },
    },
  });
  if (!row) {
    throw new AppError("Support staff account not found.", 404);
  }

  const [activityLogs, ratingsAgg, totalAssigned, totalResolved] =
    await Promise.all([
      prisma.auditLog.findMany({
        where: {
          OR: [{ actor: row.id }, { targetType: "SupportStaff", targetId: row.id }],
        },
        orderBy: { timestamp: "desc" },
        take: 40,
      }),
      prisma.supportRating.aggregate({
        where: { staffId: row.id },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      prisma.supportTicket.count({
        where: { assignedStaffId: row.id, isDeleted: false },
      }),
      prisma.supportTicket.count({
        where: {
          assignedStaffId: row.id,
          isDeleted: false,
          status: { in: ["RESOLVED", "CLOSED"] },
        },
      }),
    ]);

  return {
    staff: sanitizeStaffRecord(row),
    assignedTickets: row.assignedTickets,
    activityLogs,
    performance: {
      totalAssigned,
      totalResolved,
      openTickets: Math.max(0, totalAssigned - totalResolved),
      resolutionRate:
        totalAssigned > 0
          ? Number(((totalResolved / totalAssigned) * 100).toFixed(1))
          : 0,
      avgRating: Number((ratingsAgg._avg.rating ?? 0).toFixed(2)),
      ratingCount: ratingsAgg._count._all,
    },
  };
};

export const updateSupportStaff = async (
  staffId: string,
  adminId: string,
  payload: Record<string, unknown>,
  ipAddress: string | null = null
) => {
  const existing = await prisma.supportStaff.findUnique({ where: { id: staffId } });
  if (!existing) {
    throw new AppError("Support staff account not found.", 404);
  }

  const updates: Prisma.SupportStaffUpdateInput = {};
  if (typeof payload.name === "string" && payload.name.trim()) {
    updates.name = payload.name.trim();
  }
  if (typeof payload.email === "string" && EMAIL_REGEX.test(payload.email.trim().toLowerCase())) {
    const nextEmail = payload.email.trim().toLowerCase();
    if (nextEmail !== existing.email) {
      const dup = await prisma.supportStaff.findUnique({ where: { email: nextEmail } });
      if (dup) throw new AppError("Email already used by another staff member.", 409);
      updates.email = nextEmail;
    }
  }
  if (typeof payload.staffCode === "string" && payload.staffCode.trim()) {
    const nextCode = payload.staffCode.trim().toUpperCase();
    if (nextCode !== existing.staffCode) {
      const dup = await prisma.supportStaff.findUnique({ where: { staffCode: nextCode } });
      if (dup) throw new AppError("Staff ID code already in use.", 409);
      updates.staffCode = nextCode;
    }
  }
  if (payload.departmentId !== undefined) {
    updates.department =
      typeof payload.departmentId === "string" && isValidUuid(payload.departmentId)
        ? { connect: { id: payload.departmentId } }
        : { disconnect: true };
  }
  if (payload.roleId !== undefined) {
    updates.role =
      typeof payload.roleId === "string" && isValidUuid(payload.roleId)
        ? { connect: { id: payload.roleId } }
        : { disconnect: true };
  }
  if (Array.isArray(payload.assignedCategories)) {
    updates.assignedCategories = payload.assignedCategories
      .map((c) => String(c).trim())
      .filter(Boolean) as Prisma.InputJsonValue;
  }
  if (payload.mfaEnabled !== undefined) {
    updates.mfaEnabled = Boolean(payload.mfaEnabled);
  }
  if (payload.maxConcurrentTickets !== undefined) {
    updates.maxConcurrentTickets = Math.max(
      1,
      Math.min(200, Number(payload.maxConcurrentTickets) || 25)
    );
  }

  await runTransaction(async (tx) => {
    await tx.supportStaff.update({
      where: { id: staffId },
      data: updates,
    });
    await logAction({
      actor: adminId,
      actorRole: "super_admin",
      action: "SUPPORT_STAFF_UPDATED",
      targetType: "SupportStaff",
      targetId: staffId,
      metadata: {
        previous: {
          name: existing.name,
          email: existing.email,
          departmentId: existing.departmentId,
          roleId: existing.roleId,
          mfaEnabled: existing.mfaEnabled,
        },
        updatedKeys: Object.keys(updates),
      },
      ipAddress,
      db: tx,
    });
  });

  emitRealtimeEvent({
    event: "support_staff:permissions_updated",
    payload: { staffId },
    staffId,
    includeAdmins: true,
  });

  return getSupportStaffDetail(staffId);
};

export const updateSupportStaffPermissions = async (
  staffId: string,
  adminId: string,
  payload: {
    roleId?: unknown;
    grantKeys?: unknown;
    revokeKeys?: unknown;
  },
  ipAddress: string | null = null
) => {
  const existing = await prisma.supportStaff.findUnique({
    where: { id: staffId },
    select: { id: true, roleId: true },
  });
  if (!existing) {
    throw new AppError("Support staff account not found.", 404);
  }

  const { permissionsList: previousPermissions } =
    await resolveStaffEffectivePermissions(staffId).catch(() => ({
      permissionsList: [],
    }));

  const grantKeys = Array.isArray(payload.grantKeys)
    ? payload.grantKeys
        .map((k) => String(k).trim())
        .filter((k) => ALL_SUPPORT_PERMISSION_KEYS.has(k))
    : [];
  const revokeKeys = Array.isArray(payload.revokeKeys)
    ? payload.revokeKeys
        .map((k) => String(k).trim())
        .filter((k) => ALL_SUPPORT_PERMISSION_KEYS.has(k))
    : [];

  await runTransaction(async (tx) => {
    if (payload.roleId !== undefined) {
      await tx.supportStaff.update({
        where: { id: staffId },
        data: {
          roleId:
            typeof payload.roleId === "string" && isValidUuid(payload.roleId)
              ? payload.roleId
              : null,
        },
      });
    }

    await tx.supportStaffPermission.deleteMany({ where: { staffId } });

    const allKeys = Array.from(new Set([...grantKeys, ...revokeKeys]));
    if (allKeys.length > 0) {
      const permRows = await tx.supportPermission.findMany({
        where: { key: { in: allKeys } },
        select: { id: true, key: true },
      });
      const grantSet = new Set(grantKeys);
      const revokeSet = new Set(revokeKeys);
      const insertData = permRows.map((perm) => ({
        staffId,
        permissionId: perm.id,
        granted: revokeSet.has(perm.key) ? false : grantSet.has(perm.key),
        grantedByAdminId: isValidUuid(adminId) ? adminId : null,
      }));
      if (insertData.length > 0) {
        await tx.supportStaffPermission.createMany({ data: insertData });
      }
    }

    await logAction({
      actor: adminId,
      actorRole: "super_admin",
      action: "SUPPORT_STAFF_PERMISSIONS_UPDATED",
      targetType: "SupportStaff",
      targetId: staffId,
      metadata: {
        previousPermissions,
        roleId: payload.roleId ?? existing.roleId,
        grantKeys,
        revokeKeys,
      },
      ipAddress,
      db: tx,
    });
  });

  emitRealtimeEvent({
    event: "support_staff:permissions_updated",
    payload: { staffId },
    staffId,
    includeAdmins: true,
  });

  return getSupportStaffDetail(staffId);
};

export const updateSupportStaffStatus = async (
  staffId: string,
  adminId: string,
  payload: { status?: unknown; reason?: unknown },
  ipAddress: string | null = null
) => {
  const nextStatus = String(payload.status ?? "")
    .trim()
    .toUpperCase() as SupportStaffStatus;
  if (!["ACTIVE", "INACTIVE", "SUSPENDED"].includes(nextStatus)) {
    throw new AppError("status must be ACTIVE, INACTIVE, or SUSPENDED.", 400);
  }
  const reason =
    typeof payload.reason === "string" ? payload.reason.trim() : "";
  if (nextStatus !== "ACTIVE" && !reason) {
    throw new AppError("Reason is required when suspending or deactivating staff.", 400);
  }

  const existing = await prisma.supportStaff.findUnique({ where: { id: staffId } });
  if (!existing) throw new AppError("Support staff account not found.", 404);

  const isActive = nextStatus === "ACTIVE";

  await runTransaction(async (tx) => {
    await tx.supportStaff.update({
      where: { id: staffId },
      data: {
        status: nextStatus,
        isActive,
        availabilityStatus: isActive ? existing.availabilityStatus : "OFFLINE",
      },
    });
    await logAction({
      actor: adminId,
      actorRole: "super_admin",
      action: `SUPPORT_STAFF_STATUS_${nextStatus}`,
      targetType: "SupportStaff",
      targetId: staffId,
      metadata: {
        previousStatus: existing.status,
        newStatus: nextStatus,
        reason,
      },
      ipAddress,
      db: tx,
    });
  });

  if (!isActive) {
    disconnectSupportStaffSockets(staffId);
  } else {
    emitRealtimeEvent({
      event: "support_staff:status_updated",
      payload: { staffId, status: nextStatus },
      staffId,
      includeAdmins: true,
    });
  }

  return getSupportStaffDetail(staffId);
};

export const resetSupportStaffPassword = async (
  staffId: string,
  adminId: string,
  newPassword: unknown,
  ipAddress: string | null = null
) => {
  const password = typeof newPassword === "string" ? newPassword : "";
  if (password.length < 8) {
    throw new AppError("Password must be at least 8 characters.", 400);
  }
  const existing = await prisma.supportStaff.findUnique({ where: { id: staffId } });
  if (!existing) throw new AppError("Support staff account not found.", 404);

  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.supportStaff.update({
    where: { id: staffId },
    data: { passwordHash },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "SUPPORT_STAFF_PASSWORD_RESET",
    targetType: "SupportStaff",
    targetId: staffId,
    metadata: { staffCode: existing.staffCode },
    ipAddress,
  });

  return { reset: true };
};

export const getSupportSettings = async () => {
  await seedSupportDefaults();
  const [settings, slas] = await Promise.all([
    prisma.supportSettings.findUnique({ where: { id: "default" } }),
    prisma.supportSLA.findMany({ orderBy: { firstResponseMinutes: "asc" } }),
  ]);
  return { settings, slas };
};

export const updateSupportSettings = async (
  adminId: string,
  payload: Record<string, unknown>,
  ipAddress: string | null = null
) => {
  await seedSupportDefaults();
  const existing = await prisma.supportSettings.findUnique({ where: { id: "default" } });

  const updated = await prisma.supportSettings.update({
    where: { id: "default" },
    data: {
      ...(payload.autoAssignEnabled !== undefined
        ? { autoAssignEnabled: Boolean(payload.autoAssignEnabled) }
        : {}),
      ...(typeof payload.autoAssignStrategy === "string" &&
      ["LEAST_LOADED", "ROUND_ROBIN", "CATEGORY_MATCH"].includes(
        payload.autoAssignStrategy
      )
        ? { autoAssignStrategy: payload.autoAssignStrategy }
        : {}),
      ...(payload.requireMfaForStaff !== undefined
        ? { requireMfaForStaff: Boolean(payload.requireMfaForStaff) }
        : {}),
      ...(payload.maxAttachmentBytes !== undefined
        ? {
            maxAttachmentBytes: Math.max(
              1024 * 1024,
              Math.min(50 * 1024 * 1024, Number(payload.maxAttachmentBytes) || 15728640)
            ),
          }
        : {}),
      ...(payload.allowStaffReopenTickets !== undefined
        ? { allowStaffReopenTickets: Boolean(payload.allowStaffReopenTickets) }
        : {}),
      ...(payload.escalationNotifySuperAdmin !== undefined
        ? { escalationNotifySuperAdmin: Boolean(payload.escalationNotifySuperAdmin) }
        : {}),
      updatedByAdminId: isValidUuid(adminId) ? adminId : null,
    },
  });

  if (Array.isArray(payload.slas)) {
    for (const sla of payload.slas) {
      if (!sla || typeof sla !== "object") continue;
      const item = sla as Record<string, unknown>;
      const priority = String(item.priority ?? "").toUpperCase();
      if (!["LOW", "NORMAL", "HIGH", "URGENT", "CRITICAL"].includes(priority)) {
        continue;
      }
      await prisma.supportSLA.updateMany({
        where: { priority: priority as "LOW" | "NORMAL" | "HIGH" | "URGENT" | "CRITICAL" },
        data: {
          firstResponseMinutes: Math.max(
            5,
            Number(item.firstResponseMinutes ?? 60) || 60
          ),
          resolutionMinutes: Math.max(
            15,
            Number(item.resolutionMinutes ?? 240) || 240
          ),
          escalationAfterMinutes: Math.max(
            10,
            Number(item.escalationAfterMinutes ?? 120) || 120
          ),
        },
      });
    }
  }

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "SUPPORT_SETTINGS_UPDATED",
    targetType: "SupportSettings",
    targetId: "default",
    metadata: { previous: existing, updated },
    ipAddress,
  });

  return getSupportSettings();
};

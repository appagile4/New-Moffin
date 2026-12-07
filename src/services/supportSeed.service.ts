import { prisma } from "../config/database.js";
import {
  DEFAULT_SUPPORT_DEPARTMENTS,
  DEFAULT_SUPPORT_ROLES,
  DEFAULT_SUPPORT_SLAS,
  SUPPORT_PERMISSIONS_CATALOG,
} from "../constants/supportRbac.js";

let seedSupportPromise: Promise<void> | null = null;

export const seedSupportDefaults = async (force = false): Promise<void> => {
  if (!force && seedSupportPromise) {
    return seedSupportPromise;
  }

  const runSeed = async () => {
    // 1. Seed Permission Catalog
    const permissionIdByKey = new Map<string, string>();
    for (const item of SUPPORT_PERMISSIONS_CATALOG) {
      const record = await prisma.supportPermission.upsert({
        where: { key: item.key },
        update: {
          category: item.category,
          label: item.label,
          description: item.description,
          isSensitive: Boolean(item.isSensitive),
        },
        create: {
          key: item.key,
          category: item.category,
          label: item.label,
          description: item.description,
          isSensitive: Boolean(item.isSensitive),
        },
        select: { id: true, key: true },
      });
      permissionIdByKey.set(record.key, record.id);
    }

    // 2. Seed Departments
    const deptIdByCode = new Map<string, string>();
    for (const dept of DEFAULT_SUPPORT_DEPARTMENTS) {
      const record = await prisma.supportDepartment.upsert({
        where: { code: dept.code },
        update: {
          name: dept.name,
          description: dept.description,
        },
        create: {
          code: dept.code,
          name: dept.name,
          description: dept.description,
        },
        select: { id: true, code: true },
      });
      deptIdByCode.set(record.code, record.id);
    }

    // 3. Seed System Roles & Role-Permission links
    for (const roleDef of DEFAULT_SUPPORT_ROLES) {
      const role = await prisma.supportRole.upsert({
        where: { code: roleDef.code },
        update: {
          name: roleDef.name,
          description: roleDef.description,
          departmentId: deptIdByCode.get(roleDef.departmentCode) ?? null,
          isSystem: true,
        },
        create: {
          code: roleDef.code,
          name: roleDef.name,
          description: roleDef.description,
          departmentId: deptIdByCode.get(roleDef.departmentCode) ?? null,
          isSystem: true,
        },
        select: { id: true },
      });

      const existingLinks = await prisma.supportRolePermission.count({
        where: { roleId: role.id },
      });
      if (existingLinks === 0) {
        const rows = roleDef.permissions
          .map((key) => permissionIdByKey.get(key))
          .filter((id): id is string => Boolean(id))
          .map((permissionId) => ({
            roleId: role.id,
            permissionId,
          }));
        if (rows.length > 0) {
          await prisma.supportRolePermission.createMany({
            data: rows,
            skipDuplicates: true,
          });
        }
      }
    }

    // 4. Seed Default SLAs
    for (const sla of DEFAULT_SUPPORT_SLAS) {
      await prisma.supportSLA.upsert({
        where: { priority: sla.priority },
        update: {},
        create: sla,
      });
    }

    // 5. Seed Default Support Settings
    await prisma.supportSettings.upsert({
      where: { id: "default" },
      update: {},
      create: {
        id: "default",
        autoAssignEnabled: true,
        autoAssignStrategy: "LEAST_LOADED",
        requireMfaForStaff: false,
        maxAttachmentBytes: 15 * 1024 * 1024,
        allowStaffReopenTickets: true,
        escalationNotifySuperAdmin: true,
      },
    });
  };

  const pending = runSeed().catch((err) => {
    seedSupportPromise = null;
    throw err;
  });

  if (!force) {
    seedSupportPromise = pending;
  }

  return pending;
};

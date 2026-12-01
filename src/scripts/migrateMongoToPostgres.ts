import fs from "node:fs";
import path from "node:path";
import type {
  AdminAccountRole,
  ClientAccountStatus,
  ClientAllocationStatus,
  ClientTransactionStatus,
  CommissionMode,
  DestinationType,
  LegacyClientPaymentStatus,
  PaymentConfirmationStatus,
  PaymentMethodType,
  Prisma,
  TopUpRequestStatus,
  VendorDocumentStatus,
  VendorVerificationStatus,
  VendorWithdrawalStatus,
  WalletReferenceType,
  WalletTransactionType,
  AuditActorRole,
} from "@prisma/client";
import { disconnectDatabase, prisma } from "../config/database.js";
import { seedDefaultTiers } from "../services/tier.service.js";

const DEFAULT_BACKUP_DIR = path.resolve(
  process.cwd(),
  "backups",
  "moffin_2_backup_2026-11-28T09-54-22-157Z"
);

const OBJECT_ID_REGEX = /^[0-9a-f]{24}$/i;

const unwrapOid = (value: unknown): string | null => {
  if (!value) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (typeof value === "object" && "$oid" in (value as Record<string, unknown>)) {
    const oid = String((value as { $oid: unknown }).$oid ?? "").trim();
    return oid || null;
  }
  return null;
};

const isObjectId = (value: string | null): value is string =>
  Boolean(value && OBJECT_ID_REGEX.test(value));

const oidToUuid = (oid: string): string => {
  const h = oid.toLowerCase();
  if (!OBJECT_ID_REGEX.test(h)) {
    throw new Error(`Invalid 24-hex ObjectId: ${oid}`);
  }
  return `a0000000-${h.slice(0, 4)}-${h.slice(4, 8)}-${h.slice(8, 12)}-${h.slice(12, 24)}`;
};

const unwrapDate = (value: unknown, fallback?: Date): Date => {
  if (!value) return fallback ?? new Date();
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (typeof value === "object" && "$date" in (value as Record<string, unknown>)) {
    const raw = (value as { $date: unknown }).$date;
    const parsed = new Date(String(raw));
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback ?? new Date();
};

const unwrapOptionalDate = (value: unknown): Date | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === "object" && "$date" in (value as Record<string, unknown>)) {
    const parsed = new Date(String((value as { $date: unknown }).$date));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const unwrapJson = (value: unknown, idLookup?: Map<string, string>): Prisma.InputJsonValue => {
  if (value === null || value === undefined) return null as unknown as Prisma.InputJsonValue;
  if (typeof value !== "object") return value as Prisma.InputJsonValue;
  if (Array.isArray(value)) {
    return value.map((item) => unwrapJson(item, idLookup)) as Prisma.InputJsonArray;
  }
  const rec = value as Record<string, unknown>;
  if ("$oid" in rec && typeof rec.$oid === "string") {
    const mapped = idLookup?.get(rec.$oid) ?? (isObjectId(rec.$oid) ? oidToUuid(rec.$oid) : rec.$oid);
    return mapped;
  }
  if ("$date" in rec) {
    return unwrapDate(rec).toISOString();
  }
  const out: Record<string, Prisma.InputJsonValue> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (v !== undefined) {
      out[k] = unwrapJson(v, idLookup);
    }
  }
  return out;
};

interface CollectionReport {
  collection: string;
  targetTable: string;
  sourceCount: number;
  migratedCount: number;
  skippedCount: number;
  failedCount: number;
  targetCountAfter: number;
  skipReasons: Record<string, number>;
  status: "SUCCESS" | "COMPLETED_WITH_SKIPS" | "FAILED";
}

const chunkedCreateMany = async <T>(
  rows: T[],
  batchSize: number,
  fn: (chunk: T[]) => Promise<{ count: number }>
): Promise<number> => {
  let total = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    const res = await fn(chunk);
    total += res.count;
  }
  return total;
};

const readEjson = (dir: string, name: string): Record<string, unknown>[] => {
  const filePath = path.join(dir, `${name}.ejson.json`);
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>[];
};

const normalizePaymentMethod = (raw: unknown): PaymentMethodType => {
  const s = String(raw ?? "wallet").trim();
  const allowed: PaymentMethodType[] = [
    "bank",
    "wallet",
    "both",
    "WALLET",
    "BANK_TRANSFER",
    "GOOGLE_PAY",
  ];
  return allowed.includes(s as PaymentMethodType) ? (s as PaymentMethodType) : "wallet";
};

const normalizeClientStatus = (raw: unknown): ClientTransactionStatus => {
  const s = String(raw ?? "ASSIGNED").trim();
  const allowed: ClientTransactionStatus[] = [
    "PENDING",
    "ASSIGNED",
    "ALLOCATED",
    "AWAITING_PAYMENT",
    "PAYMENT_PENDING",
    "PAYMENT_SUBMITTED",
    "PAYMENT_CONFIRMED",
    "AWAITING_VENDOR_VERIFICATION",
    "VERIFICATION",
    "APPROVED",
    "REJECTED",
    "COMPLETED",
    "FAILED",
    "REFUNDED",
    "CANCELLED",
  ];
  return allowed.includes(s as ClientTransactionStatus) ? (s as ClientTransactionStatus) : "ASSIGNED";
};

const normalizeAllocationStatus = (raw: unknown): ClientAllocationStatus => {
  const s = String(raw ?? "ASSIGNED").trim();
  const allowed: ClientAllocationStatus[] = [
    "PENDING",
    "ASSIGNED",
    "ALLOCATED",
    "AWAITING_PAYMENT",
    "PAYMENT_SUBMITTED",
    "AWAITING_VENDOR_VERIFICATION",
    "CONFIRMED",
    "APPROVED",
    "REJECTED",
    "COMPLETED",
    "FAILED",
    "REFUNDED",
  ];
  return allowed.includes(s as ClientAllocationStatus) ? (s as ClientAllocationStatus) : "ASSIGNED";
};

const runMigration = async () => {
  const startedAt = new Date();
  const backupDir = DEFAULT_BACKUP_DIR;
  console.log(`[Migration] Using snapshot source: ${backupDir}`);

  const tierIdMap = new Map<string, string>();
  const tierByNameMap = new Map<string, string>();
  const adminIdMap = new Map<string, string>();
  const vendorIdMap = new Map<string, string>();
  const subDocIdMap = new Map<string, string>();
  const clientIdMap = new Map<string, string>();
  const destIdMap = new Map<string, string>();
  const walletIdMap = new Map<string, string>();
  const topUpIdMap = new Map<string, string>();
  const clientTxIdMap = new Map<string, string>();
  const vwIdMap = new Map<string, string>();
  const cwIdMap = new Map<string, string>();
  const anyIdMap = new Map<string, string>();

  const registerId = (map: Map<string, string>, oid: string, uuid: string) => {
    map.set(oid, uuid);
    anyIdMap.set(oid, uuid);
  };

  const reports: CollectionReport[] = [];
  const addSkip = (reasons: Record<string, number>, key: string) => {
    reasons[key] = (reasons[key] ?? 0) + 1;
  };

  try {
    await seedDefaultTiers();

    // -------------------------------------------------------------------------
    // 1. vendor_tiers (vendortiers)
    // -------------------------------------------------------------------------
    const srcTiers = readEjson(backupDir, "vendortiers");
    const existingTiers = await prisma.vendorTier.findMany();
    const pgTierByDisplay = new Map(existingTiers.map((t) => [t.displayName, t]));

    for (const t of existingTiers) {
      tierByNameMap.set(t.displayName, t.id);
      tierByNameMap.set(t.name, t.id);
    }

    let tiersMigrated = 0;
    for (const doc of srcTiers) {
      const oid = unwrapOid(doc._id);
      if (!oid || !isObjectId(oid)) continue;
      const displayName = String(doc.displayName ?? doc.name ?? "").trim();
      const existing = pgTierByDisplay.get(displayName);
      if (existing) {
        registerId(tierIdMap, oid, existing.id);
        tierByNameMap.set(displayName, existing.id);
        tiersMigrated += 1;
      } else {
        const uuid = oidToUuid(oid);
        await prisma.vendorTier.upsert({
          where: { id: uuid },
          create: {
            id: uuid,
            name: String(doc.name ?? displayName),
            divisionGroup: String(doc.divisionGroup ?? "Bronze"),
            level: doc.level ? String(doc.level) : null,
            displayName,
            minTopUp: Number(doc.minTopUp ?? 0),
            maxTopUp: Number(doc.maxTopUp ?? 0),
            commissionRate: Number(doc.commissionRate ?? 1),
            orderPriority: Number(doc.orderPriority ?? 1),
            icon: doc.icon ? String(doc.icon) : null,
            description: doc.description ? String(doc.description) : null,
            isActive: doc.isActive !== false,
            createdAt: unwrapDate(doc.createdAt),
            updatedAt: unwrapDate(doc.updatedAt),
          },
          update: {},
        });
        registerId(tierIdMap, oid, uuid);
        tierByNameMap.set(displayName, uuid);
        tiersMigrated += 1;
      }
    }
    reports.push({
      collection: "vendortiers",
      targetTable: "vendor_tiers",
      sourceCount: srcTiers.length,
      migratedCount: tiersMigrated,
      skippedCount: 0,
      failedCount: 0,
      targetCountAfter: await prisma.vendorTier.count(),
      skipReasons: {},
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 2. admins (admins)
    // -------------------------------------------------------------------------
    const srcAdmins = readEjson(backupDir, "admins");
    const existingAdmins = await prisma.adminAccount.findMany();
    const pgAdminByEmail = new Map(existingAdmins.map((a) => [a.email.toLowerCase(), a]));
    const adminsToCreate: Prisma.AdminAccountCreateManyInput[] = [];
    let adminsMigrated = 0;

    for (const doc of srcAdmins) {
      const oid = unwrapOid(doc._id);
      if (!oid || !isObjectId(oid)) continue;
      const email = String(doc.email ?? "").toLowerCase().trim();
      const existing = pgAdminByEmail.get(email);
      if (existing) {
        registerId(adminIdMap, oid, existing.id);
        adminsMigrated += 1;
        continue;
      }
      const uuid = oidToUuid(oid);
      registerId(adminIdMap, oid, uuid);
      const rawRole = String(doc.role ?? "super_admin");
      const role: AdminAccountRole =
        rawRole === "admin" || rawRole === "staff" ? rawRole : "super_admin";

      adminsToCreate.push({
        id: uuid,
        name: String(doc.name ?? "Administrator"),
        email,
        passwordHash: String(doc.password ?? ""),
        role,
        isActive: doc.isActive !== false,
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(adminsToCreate, 100, (data) =>
      prisma.adminAccount.createMany({ data, skipDuplicates: true })
    );
    adminsMigrated += adminsToCreate.length;
    reports.push({
      collection: "admins",
      targetTable: "admins",
      sourceCount: srcAdmins.length,
      migratedCount: adminsMigrated,
      skippedCount: 0,
      failedCount: 0,
      targetCountAfter: await prisma.adminAccount.count(),
      skipReasons: {},
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 3. vendors + vendor_bank_accounts + vendor_payment_wallets + vendor_documents
    // -------------------------------------------------------------------------
    const srcVendors = readEjson(backupDir, "vendors");
    const existingVendors = await prisma.vendor.findMany();
    const pgVendorByEmail = new Map(existingVendors.map((v) => [v.email.toLowerCase(), v]));
    const vendorsToCreate: Prisma.VendorCreateManyInput[] = [];
    const vendorBanksToCreate: Prisma.VendorBankAccountCreateManyInput[] = [];
    const vendorWalletsToCreate: Prisma.VendorPaymentWalletCreateManyInput[] = [];
    const vendorDocsToCreate: Prisma.VendorDocumentCreateManyInput[] = [];
    let vendorsMatchedExisting = 0;

    for (const doc of srcVendors) {
      const oid = unwrapOid(doc._id);
      if (!oid || !isObjectId(oid)) continue;
      const email = String(doc.email ?? "").toLowerCase().trim();
      const existing = pgVendorByEmail.get(email);
      const vendorUuid = existing ? existing.id : oidToUuid(oid);
      registerId(vendorIdMap, oid, vendorUuid);

      const rawTierOid = unwrapOid(doc.currentTierId);
      const tierNameKey = String(doc.currentTierDisplayName ?? doc.currentTierName ?? doc.currentTier ?? "Bronze V");
      const resolvedTierId =
        (rawTierOid ? tierIdMap.get(rawTierOid) : undefined) ??
        tierByNameMap.get(tierNameKey) ??
        tierByNameMap.get("Bronze V") ??
        null;

      if (existing) {
        vendorsMatchedExisting += 1;
      } else {
        const rawVer = String(doc.verificationStatus ?? "pending");
        const verificationStatus: VendorVerificationStatus =
          rawVer === "approved" || rawVer === "rejected" ? rawVer : "pending";
        const rawComm = String(doc.commissionMode ?? "AUTO");
        const commissionMode: CommissionMode = rawComm === "MANUAL" ? "MANUAL" : "AUTO";

        vendorsToCreate.push({
          id: vendorUuid,
          firstName: String(doc.firstName ?? "Vendor"),
          lastName: String(doc.lastName ?? ""),
          email,
          passwordHash: String(doc.password ?? ""),
          mobileNumber: String(doc.mobileNumber ?? ""),
          localMobileNumber: doc.localMobileNumber ? String(doc.localMobileNumber) : null,
          countryCode: doc.countryCode ? String(doc.countryCode) : null,
          countryIso: doc.countryIso ? String(doc.countryIso) : null,
          countryName: doc.countryName ? String(doc.countryName) : null,
          whatsappNumber: doc.whatsappNumber ? String(doc.whatsappNumber) : null,
          localWhatsappNumber: doc.localWhatsappNumber ? String(doc.localWhatsappNumber) : null,
          whatsappCountryCode: doc.whatsappCountryCode ? String(doc.whatsappCountryCode) : null,
          whatsappCountryIso: doc.whatsappCountryIso ? String(doc.whatsappCountryIso) : null,
          telegramId: doc.telegramId ? String(doc.telegramId) : null,
          profilePhoto: doc.profilePhoto ? String(doc.profilePhoto) : null,
          document: doc.document ? String(doc.document) : null,
          verificationStatus,
          rejectionReason: doc.rejectionReason ? String(doc.rejectionReason) : null,
          isActive: doc.isActive !== false,
          isEmailVerified: doc.isEmailVerified !== undefined ? Boolean(doc.isEmailVerified) : true,
          currentTierId: resolvedTierId,
          currentTier: String(doc.currentTier ?? "Bronze V"),
          currentTierName: String(doc.currentTierName ?? "Bronze V"),
          currentTierDisplayName: String(doc.currentTierDisplayName ?? "Bronze V"),
          commissionMode,
          manualCommissionRate: doc.manualCommissionRate != null ? Number(doc.manualCommissionRate) : null,
          manualCommissionReason: doc.manualCommissionReason ? String(doc.manualCommissionReason) : null,
          effectiveCommissionRate: Number(doc.effectiveCommissionRate ?? 1.0),
          createdAt: unwrapDate(doc.createdAt),
          updatedAt: unwrapDate(doc.updatedAt),
        });
      }

      const rawBanks = Array.isArray(doc.bankAccounts) ? (doc.bankAccounts as Record<string, unknown>[]) : [];
      for (const b of rawBanks) {
        const bOid = unwrapOid(b._id);
        if (!bOid || !isObjectId(bOid)) continue;
        const bUuid = oidToUuid(bOid);
        registerId(subDocIdMap, bOid, bUuid);
        vendorBanksToCreate.push({
          id: bUuid,
          vendorId: vendorUuid,
          accountNumber: String(b.accountNumber ?? ""),
          ifscCode: String(b.ifscCode ?? ""),
          bankName: String(b.bankName ?? ""),
          accountHolderName: String(b.accountHolderName ?? ""),
          branchName: String(b.branchName ?? ""),
          isDefault: Boolean(b.isDefault),
          isActive: b.isActive !== false,
          createdAt: unwrapDate(b.createdAt, unwrapDate(doc.createdAt)),
          updatedAt: unwrapDate(b.updatedAt, unwrapDate(doc.updatedAt)),
        });
      }

      const rawWallets = Array.isArray(doc.wallets) ? (doc.wallets as Record<string, unknown>[]) : [];
      for (const w of rawWallets) {
        const wOid = unwrapOid(w._id);
        if (!wOid || !isObjectId(wOid)) continue;
        const wUuid = oidToUuid(wOid);
        registerId(subDocIdMap, wOid, wUuid);
        vendorWalletsToCreate.push({
          id: wUuid,
          vendorId: vendorUuid,
          walletName: String(w.walletName ?? ""),
          walletId: String(w.walletId ?? ""),
          qrCode: w.qrCode ? String(w.qrCode) : null,
          isDefault: Boolean(w.isDefault),
          isActive: w.isActive !== false,
          createdAt: unwrapDate(w.createdAt, unwrapDate(doc.createdAt)),
          updatedAt: unwrapDate(w.updatedAt, unwrapDate(doc.updatedAt)),
        });
      }

      if (doc.document && typeof doc.document === "string" && doc.document.trim()) {
        const docStatus: VendorDocumentStatus =
          doc.verificationStatus === "approved"
            ? "approved"
            : doc.verificationStatus === "rejected"
              ? "rejected"
              : "pending";
        vendorDocsToCreate.push({
          id: `d0000000-${oid.slice(0, 4)}-${oid.slice(4, 8)}-${oid.slice(8, 12)}-${oid.slice(12, 24)}`,
          vendorId: vendorUuid,
          documentType: "kyc_document",
          title: "Primary KYC Document (Migrated)",
          fileUrl: doc.document.trim(),
          status: docStatus,
          createdAt: unwrapDate(doc.createdAt),
          updatedAt: unwrapDate(doc.updatedAt),
        });
      }
    }

    await chunkedCreateMany(vendorsToCreate, 100, (data) =>
      prisma.vendor.createMany({ data, skipDuplicates: true })
    );
    await chunkedCreateMany(vendorBanksToCreate, 200, (data) =>
      prisma.vendorBankAccount.createMany({ data, skipDuplicates: true })
    );
    await chunkedCreateMany(vendorWalletsToCreate, 200, (data) =>
      prisma.vendorPaymentWallet.createMany({ data, skipDuplicates: true })
    );
    await chunkedCreateMany(vendorDocsToCreate, 200, (data) =>
      prisma.vendorDocument.createMany({ data, skipDuplicates: true })
    );

    reports.push({
      collection: "vendors",
      targetTable: "vendors (+ bank_accounts, wallets, documents)",
      sourceCount: srcVendors.length,
      migratedCount: vendorsMatchedExisting + vendorsToCreate.length,
      skippedCount: 0,
      failedCount: 0,
      targetCountAfter: await prisma.vendor.count(),
      skipReasons: {},
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 4. clients + client_bank_accounts + client_payment_wallets
    // -------------------------------------------------------------------------
    const srcClients = readEjson(backupDir, "clients");
    const existingClients = await prisma.clientAccount.findMany();
    const pgClientByEmail = new Map(existingClients.map((c) => [c.email.toLowerCase(), c]));
    const clientsToCreate: Prisma.ClientAccountCreateManyInput[] = [];
    const clientBanksToCreate: Prisma.ClientBankAccountCreateManyInput[] = [];
    const clientWalletsToCreate: Prisma.ClientPaymentWalletCreateManyInput[] = [];
    let clientsMatchedExisting = 0;

    for (const doc of srcClients) {
      const oid = unwrapOid(doc._id);
      if (!oid || !isObjectId(oid)) continue;
      const email = String(doc.email ?? "").toLowerCase().trim();
      const existing = pgClientByEmail.get(email);
      const clientUuid = existing ? existing.id : oidToUuid(oid);
      registerId(clientIdMap, oid, clientUuid);

      if (existing) {
        clientsMatchedExisting += 1;
      } else {
        const rawStatus = String(doc.status ?? "active");
        const status: ClientAccountStatus =
          rawStatus === "inactive" || rawStatus === "blocked" ? rawStatus : "active";

        clientsToCreate.push({
          id: clientUuid,
          firstName: String(doc.firstName ?? "Client"),
          lastName: String(doc.lastName ?? ""),
          email,
          mobile: String(doc.mobile ?? ""),
          whatsappNumber: doc.whatsappNumber ? String(doc.whatsappNumber) : null,
          alternativeMobileNumber: doc.alternativeMobileNumber ? String(doc.alternativeMobileNumber) : null,
          platformUrl: doc.platformUrl ? String(doc.platformUrl) : null,
          businessType: doc.businessType ? String(doc.businessType) : null,
          telegramIds: Array.isArray(doc.telegramIds)
            ? (doc.telegramIds as string[])
            : [],
          passwordHash: String(doc.password ?? ""),
          role: String(doc.role ?? "client"),
          status,
          isActive: doc.isActive !== false,
          isBlocked: Boolean(doc.isBlocked),
          isVerified: doc.isVerified !== false,
          balance: Number(doc.balance ?? 0),
          lastLoginAt: unwrapOptionalDate(doc.lastLoginAt),
          createdAt: unwrapDate(doc.createdAt),
          updatedAt: unwrapDate(doc.updatedAt),
        });
      }

      const rawBanks = Array.isArray(doc.bankAccounts) ? (doc.bankAccounts as Record<string, unknown>[]) : [];
      for (const b of rawBanks) {
        const bOid = unwrapOid(b._id);
        if (!bOid || !isObjectId(bOid)) continue;
        const bUuid = oidToUuid(bOid);
        registerId(subDocIdMap, bOid, bUuid);
        clientBanksToCreate.push({
          id: bUuid,
          clientId: clientUuid,
          accountNumber: String(b.accountNumber ?? ""),
          ifscCode: String(b.ifscCode ?? ""),
          bankName: String(b.bankName ?? ""),
          accountHolderName: String(b.accountHolderName ?? ""),
          branchName: String(b.branchName ?? ""),
          isDefault: Boolean(b.isDefault),
          isActive: b.isActive !== false,
          createdAt: unwrapDate(b.createdAt, unwrapDate(doc.createdAt)),
          updatedAt: unwrapDate(b.updatedAt, unwrapDate(doc.updatedAt)),
        });
      }

      const rawWallets = Array.isArray(doc.wallets) ? (doc.wallets as Record<string, unknown>[]) : [];
      for (const w of rawWallets) {
        const wOid = unwrapOid(w._id);
        if (!wOid || !isObjectId(wOid)) continue;
        const wUuid = oidToUuid(wOid);
        registerId(subDocIdMap, wOid, wUuid);
        clientWalletsToCreate.push({
          id: wUuid,
          clientId: clientUuid,
          walletName: String(w.walletName ?? ""),
          walletId: String(w.walletId ?? ""),
          qrCode: w.qrCode ? String(w.qrCode) : null,
          isDefault: Boolean(w.isDefault),
          isActive: w.isActive !== false,
          createdAt: unwrapDate(w.createdAt, unwrapDate(doc.createdAt)),
          updatedAt: unwrapDate(w.updatedAt, unwrapDate(doc.updatedAt)),
        });
      }
    }

    await chunkedCreateMany(clientsToCreate, 100, (data) =>
      prisma.clientAccount.createMany({ data, skipDuplicates: true })
    );
    await chunkedCreateMany(clientBanksToCreate, 100, (data) =>
      prisma.clientBankAccount.createMany({ data, skipDuplicates: true })
    );
    await chunkedCreateMany(clientWalletsToCreate, 100, (data) =>
      prisma.clientPaymentWallet.createMany({ data, skipDuplicates: true })
    );

    reports.push({
      collection: "clients",
      targetTable: "clients (+ client_bank_accounts, client_payment_wallets)",
      sourceCount: srcClients.length,
      migratedCount: clientsMatchedExisting + clientsToCreate.length,
      skippedCount: 0,
      failedCount: 0,
      targetCountAfter: await prisma.clientAccount.count(),
      skipReasons: {},
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 5. payment_destinations
    // -------------------------------------------------------------------------
    const srcDests = readEjson(backupDir, "paymentdestinations");
    const destsToCreate: Prisma.PaymentDestinationCreateManyInput[] = [];
    for (const doc of srcDests) {
      const oid = unwrapOid(doc._id);
      if (!oid || !isObjectId(oid)) continue;
      const uuid = oidToUuid(oid);
      registerId(destIdMap, oid, uuid);
      const rawType = String(doc.type ?? "wallet");
      const type: DestinationType = rawType === "bank" ? "bank" : "wallet";
      destsToCreate.push({
        id: uuid,
        type,
        name: String(doc.name ?? "Destination"),
        bankName: doc.bankName ? String(doc.bankName) : null,
        accountNumber: doc.accountNumber ? String(doc.accountNumber) : null,
        branchName: doc.branchName ? String(doc.branchName) : null,
        ifscCode: doc.ifscCode ? String(doc.ifscCode) : null,
        accountHolderName: doc.accountHolderName ? String(doc.accountHolderName) : null,
        walletName: doc.walletName ? String(doc.walletName) : null,
        walletId: doc.walletId ? String(doc.walletId) : null,
        qrCode: doc.qrCode ? String(doc.qrCode) : null,
        minAmount: Number(doc.minAmount ?? 100),
        maxAmount: Number(doc.maxAmount ?? 5000000),
        dailyLimit: Number(doc.dailyLimit ?? 10000000),
        todayCollected: Number(doc.todayCollected ?? 0),
        instructions: doc.instructions ? String(doc.instructions) : null,
        countryName: doc.countryName ? String(doc.countryName) : null,
        countryIso: doc.countryIso ? String(doc.countryIso) : null,
        countryCode: doc.countryCode ? String(doc.countryCode) : null,
        dialCodeDisplay: doc.dialCodeDisplay ? String(doc.dialCodeDisplay) : null,
        sourceTag: String(doc.sourceTag ?? "manual"),
        isActive: doc.isActive !== false,
        createdBy: unwrapOid(doc.createdBy) ? (adminIdMap.get(unwrapOid(doc.createdBy)!) ?? unwrapOid(doc.createdBy)) : null,
        updatedBy: unwrapOid(doc.updatedBy) ? (adminIdMap.get(unwrapOid(doc.updatedBy)!) ?? unwrapOid(doc.updatedBy)) : null,
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(destsToCreate, 300, (data) =>
      prisma.paymentDestination.createMany({ data, skipDuplicates: true })
    );
    reports.push({
      collection: "paymentdestinations",
      targetTable: "payment_destinations",
      sourceCount: srcDests.length,
      migratedCount: destsToCreate.length,
      skippedCount: srcDests.length - destsToCreate.length,
      failedCount: 0,
      targetCountAfter: await prisma.paymentDestination.count(),
      skipReasons: {},
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 6. vendor_wallets
    // -------------------------------------------------------------------------
    const srcWallets = readEjson(backupDir, "vendorwallets");
    const walletsToCreate: Prisma.VendorWalletCreateManyInput[] = [];
    const walletSkips: Record<string, number> = {};
    for (const doc of srcWallets) {
      const oid = unwrapOid(doc._id);
      const rawV = unwrapOid(doc.vendorId);
      if (!oid || !isObjectId(oid) || !rawV || !vendorIdMap.has(rawV)) {
        addSkip(walletSkips, "Orphan wallet (missing parent vendor)");
        continue;
      }
      const vendorUuid = vendorIdMap.get(rawV)!;
      const uuid = oidToUuid(oid);
      registerId(walletIdMap, oid, uuid);
      walletsToCreate.push({
        id: uuid,
        vendorId: vendorUuid,
        balance: Number(doc.balance ?? 0),
        lockedBalance: Number(doc.lockedBalance ?? 0),
        totalDeposited: Number(doc.totalDeposited ?? 0),
        totalWithdrawn: Number(doc.totalWithdrawn ?? 0),
        totalCommissionEarned: Number(doc.totalCommissionEarned ?? 0),
        commissionBalance: Number(doc.commissionBalance ?? 0),
        totalClientTransacted: Number(doc.totalClientTransacted ?? 0),
        currency: String(doc.currency ?? "INR"),
        isActive: doc.isActive !== false,
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(walletsToCreate, 200, (data) =>
      prisma.vendorWallet.createMany({ data, skipDuplicates: true })
    );
    const pgWallets = await prisma.vendorWallet.findMany({
      select: { id: true, vendorId: true },
    });
    const pgWalletByVendor = new Map(pgWallets.map((w) => [w.vendorId, w.id]));
    for (const doc of srcWallets) {
      const oid = unwrapOid(doc._id);
      const rawV = unwrapOid(doc.vendorId);
      if (oid && rawV && vendorIdMap.has(rawV)) {
        const canonicalWalletId = pgWalletByVendor.get(vendorIdMap.get(rawV)!);
        if (canonicalWalletId) {
          registerId(walletIdMap, oid, canonicalWalletId);
        }
      }
    }
    const walletSkippedCount = srcWallets.length - walletsToCreate.length;
    reports.push({
      collection: "vendorwallets",
      targetTable: "vendor_wallets",
      sourceCount: srcWallets.length,
      migratedCount: walletsToCreate.length,
      skippedCount: walletSkippedCount,
      failedCount: 0,
      targetCountAfter: await prisma.vendorWallet.count(),
      skipReasons: walletSkips,
      status: walletSkippedCount > 0 ? "COMPLETED_WITH_SKIPS" : "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 7. vendor_monthly_tiers
    // -------------------------------------------------------------------------
    const srcMonthly = readEjson(backupDir, "vendormonthlytiers");
    const monthlyToCreate: Prisma.VendorMonthlyTierCreateManyInput[] = [];
    const monthlySkips: Record<string, number> = {};
    for (const doc of srcMonthly) {
      const oid = unwrapOid(doc._id);
      const rawV = unwrapOid(doc.vendorId);
      if (!oid || !isObjectId(oid) || !rawV || !vendorIdMap.has(rawV)) {
        addSkip(monthlySkips, "Orphan monthly tier (missing parent vendor)");
        continue;
      }
      const curTierOid = unwrapOid(doc.currentTierId);
      const curName = String(doc.currentTierDisplayName ?? doc.currentTierName ?? "Bronze V");
      const resolvedCurTier =
        (curTierOid ? tierIdMap.get(curTierOid) : undefined) ??
        tierByNameMap.get(curName) ??
        null;

      const nextTierOid = unwrapOid(doc.nextTierId);
      const nextName = doc.nextTierName ? String(doc.nextTierName) : null;
      const resolvedNextTier =
        (nextTierOid ? tierIdMap.get(nextTierOid) : undefined) ??
        (nextName ? tierByNameMap.get(nextName) : undefined) ??
        null;

      const commMode: CommissionMode =
        String(doc.commissionMode ?? "AUTO") === "MANUAL" ? "MANUAL" : "AUTO";

      monthlyToCreate.push({
        id: oidToUuid(oid),
        vendorId: vendorIdMap.get(rawV)!,
        year: Number(doc.year),
        month: Number(doc.month),
        monthLabel: doc.monthLabel ? String(doc.monthLabel) : null,
        totalTopUp: Number(doc.totalTopUp ?? 0),
        currentTierId: resolvedCurTier,
        currentTierName: String(doc.currentTierName ?? "Bronze V"),
        currentTierDisplayName: curName,
        commissionMode: commMode,
        manualCommissionRate: doc.manualCommissionRate != null ? Number(doc.manualCommissionRate) : null,
        manualCommissionReason: doc.manualCommissionReason ? String(doc.manualCommissionReason) : null,
        manualCommissionAssignedBy: doc.manualCommissionAssignedBy ? String(doc.manualCommissionAssignedBy) : null,
        manualCommissionAssignedAt: unwrapOptionalDate(doc.manualCommissionAssignedAt),
        effectiveCommissionRate: Number(doc.effectiveCommissionRate ?? 1.0),
        nextTierId: resolvedNextTier,
        nextTierName: nextName,
        amountToNextTier: Number(doc.amountToNextTier ?? 0),
        progressPercentage: Number(doc.progressPercentage ?? 0),
        isClosed: Boolean(doc.isClosed),
        startedAt: unwrapDate(doc.startedAt, unwrapDate(doc.createdAt)),
        lastUpdatedAt: unwrapDate(doc.lastUpdatedAt, unwrapDate(doc.updatedAt)),
        closedAt: unwrapOptionalDate(doc.closedAt),
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(monthlyToCreate, 200, (data) =>
      prisma.vendorMonthlyTier.createMany({ data, skipDuplicates: true })
    );
    const monthlySkippedCount = srcMonthly.length - monthlyToCreate.length;
    reports.push({
      collection: "vendormonthlytiers",
      targetTable: "vendor_monthly_tiers",
      sourceCount: srcMonthly.length,
      migratedCount: monthlyToCreate.length,
      skippedCount: monthlySkippedCount,
      failedCount: 0,
      targetCountAfter: await prisma.vendorMonthlyTier.count(),
      skipReasons: monthlySkips,
      status: monthlySkippedCount > 0 ? "COMPLETED_WITH_SKIPS" : "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 8. tier_movement_logs
    // -------------------------------------------------------------------------
    const srcTml = readEjson(backupDir, "tiermovementlogs");
    const tmlToCreate: Prisma.TierMovementLogCreateManyInput[] = [];
    const tmlSkips: Record<string, number> = {};
    for (const doc of srcTml) {
      const oid = unwrapOid(doc._id);
      const rawV = unwrapOid(doc.vendorId);
      if (!oid || !isObjectId(oid) || !rawV || !vendorIdMap.has(rawV)) {
        addSkip(tmlSkips, "Orphan tier movement log (missing parent vendor)");
        continue;
      }
      const rawNew = unwrapOid(doc.newTierId);
      const newName = String(doc.newTierName ?? "Bronze V");
      const resolvedNewTier =
        (rawNew ? tierIdMap.get(rawNew) : undefined) ?? tierByNameMap.get(newName);
      if (!resolvedNewTier) {
        addSkip(tmlSkips, "Unresolved newTier reference");
        continue;
      }

      const rawPrev = unwrapOid(doc.previousTierId);
      const prevName = String(doc.previousTierName ?? "None");
      const resolvedPrevTier =
        (rawPrev ? tierIdMap.get(rawPrev) : undefined) ?? tierByNameMap.get(prevName) ?? null;

      tmlToCreate.push({
        id: oidToUuid(oid),
        vendorId: vendorIdMap.get(rawV)!,
        year: Number(doc.year),
        month: Number(doc.month),
        previousTierId: resolvedPrevTier,
        previousTierName: prevName,
        newTierId: resolvedNewTier,
        newTierName: newName,
        topUpAmountAtChange: Number(doc.topUpAmountAtChange ?? 0),
        totalMonthlyTopUp: Number(doc.totalMonthlyTopUp ?? 0),
        previousCommission: Number(doc.previousCommission ?? 0),
        newCommission: Number(doc.newCommission ?? 0),
        changedAt: unwrapDate(doc.changedAt, unwrapDate(doc.createdAt)),
        reason: String(doc.reason ?? "Top-up volume threshold reached"),
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(tmlToCreate, 200, (data) =>
      prisma.tierMovementLog.createMany({ data, skipDuplicates: true })
    );
    const tmlSkippedCount = srcTml.length - tmlToCreate.length;
    reports.push({
      collection: "tiermovementlogs",
      targetTable: "tier_movement_logs",
      sourceCount: srcTml.length,
      migratedCount: tmlToCreate.length,
      skippedCount: tmlSkippedCount,
      failedCount: 0,
      targetCountAfter: await prisma.tierMovementLog.count(),
      skipReasons: tmlSkips,
      status: tmlSkippedCount > 0 ? "COMPLETED_WITH_SKIPS" : "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 9. top_up_requests
    // -------------------------------------------------------------------------
    const srcTopUps = readEjson(backupDir, "topuprequests");
    const topUpsToCreate: Prisma.TopUpRequestCreateManyInput[] = [];
    const topUpSkips: Record<string, number> = {};
    for (const doc of srcTopUps) {
      const oid = unwrapOid(doc._id);
      const rawV = unwrapOid(doc.vendorId);
      if (!oid || !isObjectId(oid) || !rawV || !vendorIdMap.has(rawV)) {
        addSkip(topUpSkips, "Orphan top-up request (missing parent vendor)");
        continue;
      }
      const uuid = oidToUuid(oid);
      registerId(topUpIdMap, oid, uuid);

      const selBankOid = unwrapOid(doc.selectedBankAccountId);
      const selWalletOid = unwrapOid(doc.selectedWalletId);
      const payConfOid = unwrapOid(doc.paymentConfirmationId);
      const createdAt = unwrapDate(doc.createdAt);

      topUpsToCreate.push({
        id: uuid,
        topUpId: String(doc.topUpId),
        vendorId: vendorIdMap.get(rawV)!,
        requestedAmount: Number(doc.requestedAmount ?? 0),
        preferredPaymentMethod: normalizePaymentMethod(doc.preferredPaymentMethod),
        selectedBankAccountId:
          selBankOid && subDocIdMap.has(selBankOid)
            ? subDocIdMap.get(selBankOid)!
            : isObjectId(selBankOid)
              ? oidToUuid(selBankOid)
              : null,
        selectedBankAccountIds: unwrapJson(doc.selectedBankAccountIds ?? [], anyIdMap),
        selectedWalletId:
          selWalletOid && subDocIdMap.has(selWalletOid)
            ? subDocIdMap.get(selWalletOid)!
            : isObjectId(selWalletOid)
              ? oidToUuid(selWalletOid)
              : null,
        selectedWalletIds: unwrapJson(doc.selectedWalletIds ?? [], anyIdMap),
        vendorBankDetails: unwrapJson(doc.vendorBankDetails ?? [], anyIdMap),
        vendorWalletDetails: unwrapJson(doc.vendorWalletDetails ?? [], anyIdMap),
        countryName: doc.countryName ? String(doc.countryName) : null,
        countryIso: doc.countryIso ? String(doc.countryIso) : null,
        countryCode: doc.countryCode ? String(doc.countryCode) : null,
        requestedDestinationIds: unwrapJson(doc.requestedDestinationIds ?? [], anyIdMap),
        requestedDestinationsSnapshot: unwrapJson(doc.requestedDestinationsSnapshot ?? [], anyIdMap),
        notes: doc.notes ? String(doc.notes) : null,
        status: String(doc.status ?? "PENDING_ADMIN_RESPONSE") as TopUpRequestStatus,
        adminResponse: doc.adminResponse ? unwrapJson(doc.adminResponse, anyIdMap) : undefined,
        paymentConfirmationId: payConfOid && isObjectId(payConfOid) ? oidToUuid(payConfOid) : null,
        createdAt,
        updatedAt: unwrapDate(doc.updatedAt, createdAt),
      });
    }
    await chunkedCreateMany(topUpsToCreate, 150, (data) =>
      prisma.topUpRequest.createMany({ data, skipDuplicates: true })
    );
    const pgTopUps = await prisma.topUpRequest.findMany({
      select: { id: true, topUpId: true },
    });
    const pgTopUpByCode = new Map(pgTopUps.map((t) => [t.topUpId, t.id]));
    for (const doc of srcTopUps) {
      const oid = unwrapOid(doc._id);
      const canonical = pgTopUpByCode.get(String(doc.topUpId ?? ""));
      if (oid && canonical) {
        registerId(topUpIdMap, oid, canonical);
      }
    }
    const topUpSkippedCount = srcTopUps.length - topUpsToCreate.length;
    reports.push({
      collection: "topuprequests",
      targetTable: "top_up_requests",
      sourceCount: srcTopUps.length,
      migratedCount: topUpsToCreate.length,
      skippedCount: topUpSkippedCount,
      failedCount: 0,
      targetCountAfter: await prisma.topUpRequest.count(),
      skipReasons: topUpSkips,
      status: topUpSkippedCount > 0 ? "COMPLETED_WITH_SKIPS" : "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 10. payment_confirmations
    // -------------------------------------------------------------------------
    const srcConfs = readEjson(backupDir, "paymentconfirmations");
    const confsToCreate: Prisma.PaymentConfirmationCreateManyInput[] = [];
    const confSkips: Record<string, number> = {};
    for (const doc of srcConfs) {
      const oid = unwrapOid(doc._id);
      const rawV = unwrapOid(doc.vendorId);
      const rawT = unwrapOid(doc.topUpRequestId);
      if (
        !oid ||
        !isObjectId(oid) ||
        !rawV ||
        !vendorIdMap.has(rawV) ||
        !rawT ||
        !topUpIdMap.has(rawT)
      ) {
        addSkip(confSkips, "Orphan payment confirmation (missing parent vendor or top-up)");
        continue;
      }

      const rawDest = unwrapOid(doc.paymentDestinationId);
      const resolvedDestId = rawDest ? (destIdMap.get(rawDest) ?? null) : null;
      const rawMethod = String(doc.paymentMethod ?? "bank");
      const paymentMethod: DestinationType = rawMethod === "wallet" ? "wallet" : "bank";
      const rawVerifiedBy = unwrapOid(doc.verifiedBy);

      confsToCreate.push({
        id: oidToUuid(oid),
        confirmationId: String(doc.confirmationId),
        topUpRequestId: topUpIdMap.get(rawT)!,
        vendorId: vendorIdMap.get(rawV)!,
        amountPaid: Number(doc.amountPaid ?? 0),
        paymentDestinationId: resolvedDestId,
        legacyDestinationId: resolvedDestId ? null : rawDest,
        paymentMethod,
        transactionId: String(doc.transactionId),
        transactionDate: unwrapDate(doc.transactionDate, unwrapDate(doc.createdAt)),
        paymentProof: String(doc.paymentProof ?? ""),
        note: doc.note ? String(doc.note) : null,
        status: String(doc.status ?? "PAYMENT_SUBMITTED") as PaymentConfirmationStatus,
        verifiedBy: rawVerifiedBy ? (adminIdMap.get(rawVerifiedBy) ?? rawVerifiedBy) : null,
        verifiedAt: unwrapOptionalDate(doc.verifiedAt),
        rejectionReason: doc.rejectionReason ? String(doc.rejectionReason) : null,
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(confsToCreate, 150, (data) =>
      prisma.paymentConfirmation.createMany({ data, skipDuplicates: true })
    );
    const confSkippedCount = srcConfs.length - confsToCreate.length;
    reports.push({
      collection: "paymentconfirmations",
      targetTable: "payment_confirmations",
      sourceCount: srcConfs.length,
      migratedCount: confsToCreate.length,
      skippedCount: confSkippedCount,
      failedCount: 0,
      targetCountAfter: await prisma.paymentConfirmation.count(),
      skipReasons: confSkips,
      status: confSkippedCount > 0 ? "COMPLETED_WITH_SKIPS" : "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 11. fcfs_queues
    // -------------------------------------------------------------------------
    const srcFcfs = readEjson(backupDir, "fcfsqueues");
    const fcfsToCreate: Prisma.FcfsQueueCreateManyInput[] = [];
    const fcfsSkips: Record<string, number> = {};
    for (const doc of srcFcfs) {
      const oid = unwrapOid(doc._id);
      const rawV = unwrapOid(doc.vendorId);
      if (!oid || !isObjectId(oid) || !rawV || !vendorIdMap.has(rawV)) {
        addSkip(fcfsSkips, "Orphan FCFS entry (missing parent vendor)");
        continue;
      }
      fcfsToCreate.push({
        id: oidToUuid(oid),
        vendorId: vendorIdMap.get(rawV)!,
        priorityPosition: Number(doc.priorityPosition ?? 1),
        isActive: doc.isActive !== false,
        lastAllocatedAt: unwrapOptionalDate(doc.lastAllocatedAt),
        consecutiveSkips: Number(doc.consecutiveSkips ?? 0),
        totalAllocatedTransactions: Number(doc.totalAllocatedTransactions ?? 0),
        totalAllocatedVolume: Number(doc.totalAllocatedVolume ?? 0),
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(fcfsToCreate, 100, (data) =>
      prisma.fcfsQueue.createMany({ data, skipDuplicates: true })
    );
    reports.push({
      collection: "fcfsqueues",
      targetTable: "fcfs_queues",
      sourceCount: srcFcfs.length,
      migratedCount: fcfsToCreate.length,
      skippedCount: srcFcfs.length - fcfsToCreate.length,
      failedCount: 0,
      targetCountAfter: await prisma.fcfsQueue.count(),
      skipReasons: fcfsSkips,
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 12. client_transactions
    // -------------------------------------------------------------------------
    const srcCtx = readEjson(backupDir, "clienttransactions");
    const ctxToCreate: Prisma.ClientTransactionCreateManyInput[] = [];
    const ctxSkips: Record<string, number> = {};
    for (const doc of srcCtx) {
      const oid = unwrapOid(doc._id);
      const rawC = unwrapOid(doc.clientId);
      if (!oid || !isObjectId(oid) || !rawC || !clientIdMap.has(rawC)) {
        addSkip(ctxSkips, "Orphan client transaction (missing parent client)");
        continue;
      }
      const uuid = oidToUuid(oid);
      registerId(clientTxIdMap, oid, uuid);

      const rawV = unwrapOid(doc.vendorId);
      const rawAppBy = unwrapOid(doc.approvedBy);
      const rawRejBy = unwrapOid(doc.rejectedBy);

      ctxToCreate.push({
        id: uuid,
        transactionId: String(doc.transactionId),
        clientId: clientIdMap.get(rawC)!,
        vendorId: rawV ? (vendorIdMap.get(rawV) ?? null) : null,
        requestedAmount: Number(doc.requestedAmount ?? doc.allocatedAmount ?? 0),
        allocatedAmount: Number(doc.allocatedAmount ?? 0),
        submittedAmount: Number(doc.submittedAmount ?? 0),
        approvedAmount: Number(doc.approvedAmount ?? 0),
        paymentMethod: normalizePaymentMethod(doc.paymentMethod),
        status: normalizeClientStatus(doc.status),
        allocationStatus: normalizeAllocationStatus(doc.allocationStatus),
        paymentDetails: doc.paymentDetails ? unwrapJson(doc.paymentDetails, anyIdMap) : undefined,
        externalTransactionId: doc.externalTransactionId ? String(doc.externalTransactionId) : null,
        submittedWalletId: doc.submittedWalletId ? String(doc.submittedWalletId) : null,
        submittedBankId: doc.submittedBankId ? String(doc.submittedBankId) : null,
        submittedAt: unwrapOptionalDate(doc.submittedAt),
        approvedAt: unwrapOptionalDate(doc.approvedAt),
        approvedBy: rawAppBy ? (vendorIdMap.get(rawAppBy) ?? null) : null,
        rejectedAt: unwrapOptionalDate(doc.rejectedAt),
        rejectedBy: rawRejBy ? (vendorIdMap.get(rawRejBy) ?? null) : null,
        rejectionReason: doc.rejectionReason ? String(doc.rejectionReason) : null,
        financialSettlement: doc.financialSettlement ? unwrapJson(doc.financialSettlement, anyIdMap) : undefined,
        vendorBalanceBefore: doc.vendorBalanceBefore != null ? Number(doc.vendorBalanceBefore) : null,
        vendorBalanceAfter: doc.vendorBalanceAfter != null ? Number(doc.vendorBalanceAfter) : null,
        tierAtTransaction: doc.tierAtTransaction ? String(doc.tierAtTransaction) : null,
        commissionPercentage: Number(doc.commissionPercentage ?? 0),
        commissionAmount: Number(doc.commissionAmount ?? 0),
        priorityPosition: doc.priorityPosition != null ? Number(doc.priorityPosition) : null,
        clientReference: doc.clientReference ? String(doc.clientReference) : null,
        idempotencyKey: doc.idempotencyKey ? String(doc.idempotencyKey) : null,
        ipAddress: doc.ipAddress ? String(doc.ipAddress) : null,
        allocationTimestamp: unwrapOptionalDate(doc.allocationTimestamp),
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(ctxToCreate, 150, (data) =>
      prisma.clientTransaction.createMany({ data, skipDuplicates: true })
    );
    const pgCtxs = await prisma.clientTransaction.findMany({
      select: { id: true, transactionId: true },
    });
    const pgCtxByCode = new Map(pgCtxs.map((c) => [c.transactionId, c.id]));
    for (const doc of srcCtx) {
      const oid = unwrapOid(doc._id);
      const canonical = pgCtxByCode.get(String(doc.transactionId ?? ""));
      if (oid && canonical) {
        registerId(clientTxIdMap, oid, canonical);
      }
    }
    const ctxSkippedCount = srcCtx.length - ctxToCreate.length;
    reports.push({
      collection: "clienttransactions",
      targetTable: "client_transactions",
      sourceCount: srcCtx.length,
      migratedCount: ctxToCreate.length,
      skippedCount: ctxSkippedCount,
      failedCount: 0,
      targetCountAfter: await prisma.clientTransaction.count(),
      skipReasons: ctxSkips,
      status: ctxSkippedCount > 0 ? "COMPLETED_WITH_SKIPS" : "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 13. legacy_client_payments (clientpayments)
    // -------------------------------------------------------------------------
    const srcCp = readEjson(backupDir, "clientpayments");
    const cpToCreate: Prisma.LegacyClientPaymentCreateManyInput[] = [];
    const cpSkips: Record<string, number> = {};
    for (const doc of srcCp) {
      const oid = unwrapOid(doc._id);
      const rawC = unwrapOid(doc.clientRef ?? doc.clientId);
      if (!oid || !isObjectId(oid) || !rawC || !clientIdMap.has(rawC)) {
        addSkip(cpSkips, "Orphan legacy client payment (missing parent client)");
        continue;
      }
      const rawV = unwrapOid(doc.vendorId);
      cpToCreate.push({
        id: oidToUuid(oid),
        paymentId: String(doc.paymentId),
        clientId: clientIdMap.get(rawC)!,
        vendorId: rawV ? (vendorIdMap.get(rawV) ?? null) : null,
        amount: Number(doc.amount ?? 0),
        paymentMethod: String(doc.paymentMethod ?? "wallet"),
        bankDetails: unwrapJson(doc.bankDetails ?? {}, anyIdMap),
        walletDetails: unwrapJson(doc.walletDetails ?? {}, anyIdMap),
        fcfsSequenceAtAssignment: Number(doc.fcfsSequenceAtAssignment ?? 0),
        fcfsPositionAtAssignment: Number(doc.fcfsPositionAtAssignment ?? 0),
        assignedAt: unwrapDate(doc.assignedAt, unwrapDate(doc.createdAt)),
        transactionId: doc.transactionId ? String(doc.transactionId) : null,
        paymentTime: unwrapOptionalDate(doc.paymentTime),
        paymentProof: doc.paymentProof ? String(doc.paymentProof) : null,
        clientNote: doc.clientNote ? String(doc.clientNote) : null,
        clientSubmittedAt: unwrapOptionalDate(doc.clientSubmittedAt),
        status: String(doc.status ?? "ASSIGNED") as LegacyClientPaymentStatus,
        vendorConfirmedAt: unwrapOptionalDate(doc.vendorConfirmedAt),
        vendorRejectedAt: unwrapOptionalDate(doc.vendorRejectedAt),
        vendorRejectionReason: doc.vendorRejectionReason ? String(doc.vendorRejectionReason) : null,
        vendorBalanceBefore: doc.vendorBalanceBefore != null ? Number(doc.vendorBalanceBefore) : null,
        vendorBalanceAfter: doc.vendorBalanceAfter != null ? Number(doc.vendorBalanceAfter) : null,
        commissionSnapshot: unwrapJson(doc.commissionSnapshot ?? {}, anyIdMap),
        clientReference: doc.clientReference ? String(doc.clientReference) : null,
        ipAddress: doc.ipAddress ? String(doc.ipAddress) : null,
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(cpToCreate, 100, (data) =>
      prisma.legacyClientPayment.createMany({ data, skipDuplicates: true })
    );
    reports.push({
      collection: "clientpayments",
      targetTable: "legacy_client_payments",
      sourceCount: srcCp.length,
      migratedCount: cpToCreate.length,
      skippedCount: srcCp.length - cpToCreate.length,
      failedCount: 0,
      targetCountAfter: await prisma.legacyClientPayment.count(),
      skipReasons: cpSkips,
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 14. client_wallet_transactions
    // -------------------------------------------------------------------------
    const srcCwt = readEjson(backupDir, "clientwallettransactions");
    const cwtToCreate: Prisma.ClientWalletTransactionCreateManyInput[] = [];
    const cwtSkips: Record<string, number> = {};
    for (const doc of srcCwt) {
      const oid = unwrapOid(doc._id);
      const rawC = unwrapOid(doc.clientId);
      if (!oid || !isObjectId(oid) || !rawC || !clientIdMap.has(rawC)) {
        addSkip(cwtSkips, "Orphan client wallet transaction (missing parent client)");
        continue;
      }
      const rawClientTx = unwrapOid(doc.clientTransactionId);
      cwtToCreate.push({
        id: oidToUuid(oid),
        transactionNumber: String(doc.transactionNumber),
        clientId: clientIdMap.get(rawC)!,
        clientTxId: rawClientTx ? (clientTxIdMap.get(rawClientTx) ?? null) : null,
        transactionCode: doc.transactionId ? String(doc.transactionId) : null,
        entryType: String(doc.type ?? "CREDIT"),
        transactionType: String(doc.transactionType ?? "PAYMENT_RECEIVED"),
        amount: Number(doc.amount ?? 0),
        balanceBefore: Number(doc.balanceBefore ?? 0),
        balanceAfter: Number(doc.balanceAfter ?? 0),
        currency: String(doc.currency ?? "INR"),
        description: doc.description ? String(doc.description) : null,
        status: String(doc.status ?? "COMPLETED"),
        metadata: unwrapJson(doc.metadata ?? {}, anyIdMap),
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(cwtToCreate, 100, (data) =>
      prisma.clientWalletTransaction.createMany({ data, skipDuplicates: true })
    );
    reports.push({
      collection: "clientwallettransactions",
      targetTable: "client_wallet_transactions",
      sourceCount: srcCwt.length,
      migratedCount: cwtToCreate.length,
      skippedCount: srcCwt.length - cwtToCreate.length,
      failedCount: 0,
      targetCountAfter: await prisma.clientWalletTransaction.count(),
      skipReasons: cwtSkips,
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 15. vendor_withdrawals
    // -------------------------------------------------------------------------
    const srcVw = readEjson(backupDir, "vendorwithdrawals");
    const vwToCreate: Prisma.VendorWithdrawalCreateManyInput[] = [];
    const vwSkips: Record<string, number> = {};
    for (const doc of srcVw) {
      const oid = unwrapOid(doc._id);
      const rawV = unwrapOid(doc.vendorId);
      if (!oid || !isObjectId(oid) || !rawV || !vendorIdMap.has(rawV)) {
        addSkip(vwSkips, "Orphan vendor withdrawal (missing parent vendor)");
        continue;
      }
      const uuid = oidToUuid(oid);
      registerId(vwIdMap, oid, uuid);
      const selOid = unwrapOid(doc.selectedAccountId);
      const rawDestType = String(doc.destinationType ?? "wallet");
      const destinationType: DestinationType = rawDestType === "bank" ? "bank" : "wallet";

      vwToCreate.push({
        id: uuid,
        withdrawalId: String(doc.withdrawalId),
        vendorId: vendorIdMap.get(rawV)!,
        amount: Number(doc.amount ?? 0),
        destinationType,
        isManualDestination: Boolean(doc.isManualDestination),
        selectedAccountId: selOid ? (subDocIdMap.get(selOid) ?? (isObjectId(selOid) ? oidToUuid(selOid) : null)) : null,
        destinationDetails: unwrapJson(doc.destinationDetails ?? {}, anyIdMap),
        notes: doc.notes ? String(doc.notes) : null,
        status: String(doc.status ?? "PENDING_ADMIN_PAYMENT") as VendorWithdrawalStatus,
        adminPaymentDetails: doc.adminPaymentDetails ? unwrapJson(doc.adminPaymentDetails, anyIdMap) : undefined,
        vendorConfirmation: doc.vendorConfirmation ? unwrapJson(doc.vendorConfirmation, anyIdMap) : undefined,
        financialSettlement: doc.financialSettlement ? unwrapJson(doc.financialSettlement, anyIdMap) : undefined,
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(vwToCreate, 100, (data) =>
      prisma.vendorWithdrawal.createMany({ data, skipDuplicates: true })
    );
    reports.push({
      collection: "vendorwithdrawals",
      targetTable: "vendor_withdrawals",
      sourceCount: srcVw.length,
      migratedCount: vwToCreate.length,
      skippedCount: srcVw.length - vwToCreate.length,
      failedCount: 0,
      targetCountAfter: await prisma.vendorWithdrawal.count(),
      skipReasons: vwSkips,
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 16. client_withdrawals
    // -------------------------------------------------------------------------
    const srcCw = readEjson(backupDir, "clientwithdrawals");
    const cwToCreate: Prisma.ClientWithdrawalCreateManyInput[] = [];
    const cwSkips: Record<string, number> = {};
    for (const doc of srcCw) {
      const oid = unwrapOid(doc._id);
      const rawC = unwrapOid(doc.clientId);
      if (!oid || !isObjectId(oid) || !rawC || !clientIdMap.has(rawC)) {
        addSkip(cwSkips, "Orphan client withdrawal (missing parent client)");
        continue;
      }
      const uuid = oidToUuid(oid);
      registerId(cwIdMap, oid, uuid);
      const selOid = unwrapOid(doc.selectedAccountId);
      const rawDestType = String(doc.destinationType ?? "bank");
      const destinationType: DestinationType = rawDestType === "wallet" ? "wallet" : "bank";

      cwToCreate.push({
        id: uuid,
        withdrawalId: String(doc.withdrawalId),
        clientId: clientIdMap.get(rawC)!,
        amount: Number(doc.amount ?? 0),
        destinationType,
        isManualDestination: Boolean(doc.isManualDestination),
        selectedAccountId: selOid ? (subDocIdMap.get(selOid) ?? (isObjectId(selOid) ? oidToUuid(selOid) : null)) : null,
        destinationDetails: unwrapJson(doc.destinationDetails ?? {}, anyIdMap),
        notes: doc.notes ? String(doc.notes) : null,
        status: String(doc.status ?? "PENDING_ADMIN_PAYMENT") as VendorWithdrawalStatus,
        adminPaymentDetails: doc.adminPaymentDetails ? unwrapJson(doc.adminPaymentDetails, anyIdMap) : undefined,
        clientConfirmation: doc.clientConfirmation ? unwrapJson(doc.clientConfirmation, anyIdMap) : undefined,
        financialSettlement: doc.financialSettlement ? unwrapJson(doc.financialSettlement, anyIdMap) : undefined,
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(cwToCreate, 100, (data) =>
      prisma.clientWithdrawal.createMany({ data, skipDuplicates: true })
    );
    reports.push({
      collection: "clientwithdrawals",
      targetTable: "client_withdrawals",
      sourceCount: srcCw.length,
      migratedCount: cwToCreate.length,
      skippedCount: srcCw.length - cwToCreate.length,
      failedCount: 0,
      targetCountAfter: await prisma.clientWithdrawal.count(),
      skipReasons: cwSkips,
      status: "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 17. wallet_transactions
    // -------------------------------------------------------------------------
    const srcWtx = readEjson(backupDir, "wallettransactions");
    const wtxToCreate: Prisma.WalletTransactionCreateManyInput[] = [];
    const wtxSkips: Record<string, number> = {};
    for (const doc of srcWtx) {
      const oid = unwrapOid(doc._id);
      const rawV = unwrapOid(doc.vendorId);
      const rawW = unwrapOid(doc.walletId);
      if (
        !oid ||
        !isObjectId(oid) ||
        !rawV ||
        !vendorIdMap.has(rawV) ||
        !rawW ||
        !walletIdMap.has(rawW)
      ) {
        addSkip(wtxSkips, "Orphan wallet transaction (missing parent vendor or wallet)");
        continue;
      }

      const rawRef = unwrapOid(doc.referenceId);
      const resolvedRef = rawRef
        ? (anyIdMap.get(rawRef) ?? (isObjectId(rawRef) ? oidToUuid(rawRef) : rawRef))
        : "unknown";

      wtxToCreate.push({
        id: oidToUuid(oid),
        transactionNumber: String(doc.transactionNumber),
        vendorId: vendorIdMap.get(rawV)!,
        walletId: walletIdMap.get(rawW)!,
        transactionType: String(doc.transactionType) as WalletTransactionType,
        amount: Number(doc.amount ?? 0),
        balanceBefore: Number(doc.balanceBefore ?? 0),
        balanceAfter: Number(doc.balanceAfter ?? 0),
        referenceType: String(doc.referenceType) as WalletReferenceType,
        referenceId: resolvedRef,
        description: doc.description ? String(doc.description) : null,
        createdBy: doc.createdBy ? String(doc.createdBy) : "system",
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(wtxToCreate, 200, (data) =>
      prisma.walletTransaction.createMany({ data, skipDuplicates: true })
    );
    const wtxSkippedCount = srcWtx.length - wtxToCreate.length;
    reports.push({
      collection: "wallettransactions",
      targetTable: "wallet_transactions",
      sourceCount: srcWtx.length,
      migratedCount: wtxToCreate.length,
      skippedCount: wtxSkippedCount,
      failedCount: 0,
      targetCountAfter: await prisma.walletTransaction.count(),
      skipReasons: wtxSkips,
      status: wtxSkippedCount > 0 ? "COMPLETED_WITH_SKIPS" : "SUCCESS",
    });

    // -------------------------------------------------------------------------
    // 18. audit_logs
    // -------------------------------------------------------------------------
    const srcAudits = readEjson(backupDir, "auditlogs");
    const auditsToCreate: Prisma.AuditLogCreateManyInput[] = [];
    for (const doc of srcAudits) {
      const oid = unwrapOid(doc._id);
      if (!oid || !isObjectId(oid)) continue;

      const rawActor = unwrapOid(doc.actor);
      const actor = rawActor
        ? (anyIdMap.get(rawActor) ?? (isObjectId(rawActor) ? oidToUuid(rawActor) : rawActor))
        : "system";
      const rawTarget = unwrapOid(doc.targetId);
      const targetId = rawTarget
        ? (anyIdMap.get(rawTarget) ?? (isObjectId(rawTarget) ? oidToUuid(rawTarget) : rawTarget))
        : "unknown";

      const rawRole = String(doc.actorRole ?? "system");
      const allowedRoles: AuditActorRole[] = [
        "super_admin",
        "admin",
        "staff",
        "vendor",
        "client",
        "system",
      ];
      const actorRole: AuditActorRole = allowedRoles.includes(rawRole as AuditActorRole)
        ? (rawRole as AuditActorRole)
        : "system";

      auditsToCreate.push({
        id: oidToUuid(oid),
        actor,
        actorRole,
        action: String(doc.action ?? "UNKNOWN"),
        targetType: String(doc.targetType ?? "System"),
        targetId,
        metadata: unwrapJson(doc.metadata ?? {}, anyIdMap),
        ipAddress: doc.ipAddress ? String(doc.ipAddress) : null,
        timestamp: unwrapDate(doc.timestamp, unwrapDate(doc.createdAt)),
        createdAt: unwrapDate(doc.createdAt),
        updatedAt: unwrapDate(doc.updatedAt),
      });
    }
    await chunkedCreateMany(auditsToCreate, 300, (data) =>
      prisma.auditLog.createMany({ data, skipDuplicates: true })
    );
    reports.push({
      collection: "auditlogs",
      targetTable: "audit_logs",
      sourceCount: srcAudits.length,
      migratedCount: auditsToCreate.length,
      skippedCount: srcAudits.length - auditsToCreate.length,
      failedCount: 0,
      targetCountAfter: await prisma.auditLog.count(),
      skipReasons: {},
      status: "SUCCESS",
    });

    // Write structured reports
    const finishedAt = new Date();
    const reportsDir = path.resolve(process.cwd(), "reports");
    fs.mkdirSync(reportsDir, { recursive: true });

    const summary = {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationSeconds: Number(((finishedAt.getTime() - startedAt.getTime()) / 1000).toFixed(2)),
      sourceSnapshot: backupDir,
      totals: {
        collections: reports.length,
        sourceRecords: reports.reduce((s, r) => s + r.sourceCount, 0),
        migratedRecords: reports.reduce((s, r) => s + r.migratedCount, 0),
        skippedRecords: reports.reduce((s, r) => s + r.skippedCount, 0),
        failedRecords: reports.reduce((s, r) => s + r.failedCount, 0),
      },
      collections: reports,
    };

    const jsonPath = path.join(reportsDir, "mongodb_to_postgres_migration_report.json");
    fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2), "utf8");

    const mdLines = [
      "# MongoDB to PostgreSQL Migration Report",
      "",
      `- **Source Snapshot:** \`${backupDir}\``,
      `- **Started:** ${summary.startedAt}`,
      `- **Finished:** ${summary.finishedAt} (${summary.durationSeconds}s)`,
      `- **Total Source Records:** ${summary.totals.sourceRecords}`,
      `- **Total Migrated / Mapped Records:** ${summary.totals.migratedRecords}`,
      `- **Total Skipped Orphans:** ${summary.totals.skippedRecords}`,
      `- **Total Failed Records:** ${summary.totals.failedRecords}`,
      "",
      "| Mongo Collection | PostgreSQL Table | Source | Migrated | Skipped | Failed | Target Row Count | Status | Skip Reason Summary |",
      "|---|---|---:|---:|---:|---:|---:|---|---|",
      ...reports.map((r) => {
        const reasons =
          Object.entries(r.skipReasons)
            .map(([k, v]) => `${v}x ${k}`)
            .join("; ") || "None";
        return `| \`${r.collection}\` | \`${r.targetTable}\` | ${r.sourceCount} | ${r.migratedCount} | ${r.skippedCount} | ${r.failedCount} | ${r.targetCountAfter} | ${r.status} | ${reasons} |`;
      }),
      "",
    ];
    const mdPath = path.join(reportsDir, "mongodb_to_postgres_migration_report.md");
    fs.writeFileSync(mdPath, mdLines.join("\n"), "utf8");

    console.log(
      `[Migration] Complete in ${summary.durationSeconds}s -> Source: ${summary.totals.sourceRecords}, Migrated: ${summary.totals.migratedRecords}, Skipped orphans: ${summary.totals.skippedRecords}, Failed: ${summary.totals.failedRecords}`
    );
    console.log(`[Migration] Reports saved to:\n  - ${jsonPath}\n  - ${mdPath}`);
  } finally {
    await disconnectDatabase();
  }
};

void runMigration().catch((err) => {
  console.error("Migration error:", err);
  process.exit(1);
});

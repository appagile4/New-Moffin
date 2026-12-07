import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AdminAccount } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import { logAction } from "./audit.service.js";
import { getEnrichedAuditLogs } from "./adminClient.service.js";

let cachedSupabaseAdmin: SupabaseClient | null = null;

export const getSupabaseAdminClient = (): SupabaseClient => {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new AppError(
      "Supabase service role credentials are not configured on the server.",
      500
    );
  }
  if (!cachedSupabaseAdmin) {
    cachedSupabaseAdmin = createClient(
      env.supabaseUrl,
      env.supabaseServiceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  }
  return cachedSupabaseAdmin;
};

export const createEphemeralSupabaseAnonClient = (): SupabaseClient =>
  createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

export const sanitizeAdminRecord = (admin: AdminAccount) => {
  const {
    passwordHash: _passwordHash,
    otpCodeHash: _otpCodeHash,
    otpExpiresAt: _otpExpiresAt,
    otpAttempts: _otpAttempts,
    otpLastSentAt: _otpLastSentAt,
    ...safe
  } = admin;
  return safe;
};

const findSupabaseUserByEmail = async (email: string) => {
  const adminClient = getSupabaseAdminClient();
  let page = 1;
  while (page <= 10) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) {
      throw new AppError(
        `Supabase user lookup failed: ${error.message}`,
        500
      );
    }
    const found = data.users.find(
      (u) => u.email?.toLowerCase() === email.toLowerCase()
    );
    if (found) return found;
    if (data.users.length < 200) break;
    page += 1;
  }
  return null;
};

export const ensureSupabaseAdminUser = async ({
  admin,
  plainPassword,
}: {
  admin: AdminAccount;
  plainPassword: string;
}): Promise<string> => {
  const adminClient = getSupabaseAdminClient();

  if (admin.supabaseUserId) {
    return admin.supabaseUserId;
  }

  let supaUser = await findSupabaseUserByEmail(admin.email);
  if (!supaUser) {
    const { data, error } = await adminClient.auth.admin.createUser({
      email: admin.email,
      password: plainPassword,
      email_confirm: true,
      user_metadata: {
        role: admin.role,
        name: admin.name,
        pgAdminId: admin.id,
      },
    });
    if (error || !data.user) {
      throw new AppError(
        `Failed to provision SuperAdmin in Supabase Auth: ${error?.message ?? "Unknown error"}`,
        500
      );
    }
    supaUser = data.user;
  } else {
    await adminClient.auth.admin.updateUserById(supaUser.id, {
      password: plainPassword,
      email_confirm: true,
      user_metadata: {
        ...(supaUser.user_metadata ?? {}),
        role: admin.role,
        name: admin.name,
        pgAdminId: admin.id,
      },
    });
  }

  await prisma.adminAccount.update({
    where: { id: admin.id },
    data: { supabaseUserId: supaUser.id },
  });

  return supaUser.id;
};

export const seedSuperAdmin = async (): Promise<void> => {
  try {
    const defaultEmail = (
      process.env.ADMIN_EMAIL?.trim() || "admin@moffin.com"
    ).toLowerCase();
    const defaultPassword =
      process.env.ADMIN_PASSWORD?.trim() || "Admin@123456";

    let admin = await prisma.adminAccount.findUnique({
      where: { email: defaultEmail },
    });

    if (!admin) {
      const totalAdmins = await prisma.adminAccount.count();
      if (totalAdmins === 0) {
        const passwordHash = await bcrypt.hash(defaultPassword, 10);
        admin = await prisma.adminAccount.create({
          data: {
            name: "Super Administrator",
            email: defaultEmail,
            passwordHash,
            role: "super_admin",
            isActive: true,
          },
        });
        console.log(`Default SuperAdmin seeded in PG: ${defaultEmail}`);
      } else {
        const primarySuperAdmin = await prisma.adminAccount.findFirst({
          where: { role: "super_admin", isActive: true },
          orderBy: { createdAt: "asc" },
        });
        admin = primarySuperAdmin;
      }
    }

    if (admin && !admin.supabaseUserId && env.supabaseServiceRoleKey) {
      const passwordMatchesDefault =
        admin.passwordHash &&
        (await bcrypt.compare(defaultPassword, admin.passwordHash));
      if (passwordMatchesDefault) {
        await ensureSupabaseAdminUser({
          admin,
          plainPassword: defaultPassword,
        });
      }
    }
  } catch (error) {
    console.error(
      "SuperAdmin seed warning:",
      error instanceof Error ? error.message : error
    );
  }
};

export const loginSuperAdmin = async ({
  email,
  password,
  ipAddress = null,
}: {
  email?: unknown;
  password?: unknown;
  ipAddress?: string | null;
}) => {
  const cleanEmail =
    typeof email === "string" ? email.toLowerCase().trim() : "";
  const rawPassword = typeof password === "string" ? password : "";

  if (!cleanEmail || !rawPassword) {
    throw new AppError("Please provide both email and password", 400);
  }

  const admin = await prisma.adminAccount.findUnique({
    where: { email: cleanEmail },
  });

  if (!admin) {
    throw new AppError("Invalid email or password", 401);
  }

  if (!admin.isActive) {
    throw new AppError(
      "Your administrator account has been deactivated",
      403
    );
  }

  if (admin.role !== "super_admin") {
    throw new AppError(
      "Forbidden. SuperAdmin role is required for portal access.",
      403
    );
  }

  // Lazy-provision migrated MongoDB SuperAdmin in Supabase Auth once password matches stored hash
  if (!admin.supabaseUserId) {
    const hashMatch =
      admin.passwordHash &&
      (await bcrypt.compare(rawPassword, admin.passwordHash));
    if (!hashMatch) {
      throw new AppError("Invalid email or password", 401);
    }
    await ensureSupabaseAdminUser({ admin, plainPassword: rawPassword });
  }

  const anonClient = createEphemeralSupabaseAnonClient();
  const { data: authData, error: authError } =
    await anonClient.auth.signInWithPassword({
      email: cleanEmail,
      password: rawPassword,
    });

  if (authError || !authData.session || !authData.user) {
    throw new AppError("Invalid email or password", 401);
  }

  const updatedAdmin = await prisma.adminAccount.update({
    where: { id: admin.id },
    data: {
      supabaseUserId: admin.supabaseUserId ?? authData.user.id,
      lastLoginAt: new Date(),
    },
  });

  await logAction({
    actor: admin.id,
    actorRole: "super_admin",
    action: "SUPERADMIN_LOGGED_IN",
    targetType: "Admin",
    targetId: admin.id,
    metadata: { email: cleanEmail, authProvider: "supabase_password" },
    ipAddress,
  });

  return {
    token: authData.session.access_token,
    refreshToken: authData.session.refresh_token,
    expiresIn: authData.session.expires_in,
    admin: sanitizeAdminRecord(updatedAdmin),
  };
};

export const refreshSuperAdminSession = async (refreshToken: string) => {
  if (!refreshToken) {
    throw new AppError("Refresh token missing", 401);
  }

  const anonClient = createEphemeralSupabaseAnonClient();
  const { data, error } = await anonClient.auth.refreshSession({
    refresh_token: refreshToken,
  });

  if (error || !data.session || !data.user?.email) {
    throw new AppError("Session expired. Please sign in again.", 401);
  }

  const admin = await prisma.adminAccount.findFirst({
    where: {
      OR: [
        { supabaseUserId: data.user.id },
        { email: data.user.email.toLowerCase() },
      ],
    },
  });

  if (!admin || !admin.isActive || admin.role !== "super_admin") {
    throw new AppError("Forbidden. Active SuperAdmin privileges required.", 403);
  }

  return {
    token: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresIn: data.session.expires_in,
    admin: sanitizeAdminRecord(admin),
  };
};

export const getAdminProfileById = async (adminId: string) => {
  const admin = await prisma.adminAccount.findUnique({
    where: { id: adminId },
  });
  if (!admin) {
    throw new AppError("Admin account not found", 404);
  }
  return sanitizeAdminRecord(admin);
};

export const getAdminDashboardSummary = async () => {
  const fourteenDaysAgo = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000);
  fourteenDaysAgo.setHours(0, 0, 0, 0);

  const [
    vendorsGrouped,
    vendorWalletsAgg,
    clientsTotal,
    clientsActive,
    clientsBlocked,
    clientsWalletAgg,
    topUpsGrouped,
    confirmationsGrouped,
    recentApprovedConfirmations,
    clientTxGrouped,
    recentClientTx,
    vendorWithdrawalsGrouped,
    activeClientWithdrawals,
    tiersCount,
    fcfsActiveCount,
    recentOrders,
    recentVendors,
    recentTopUps,
    auditResult,
  ] = await Promise.all([
    prisma.vendor.groupBy({
      by: ["verificationStatus", "isActive"],
      _count: { _all: true },
    }),
    prisma.vendorWallet.aggregate({
      _sum: {
        balance: true,
        lockedBalance: true,
        totalDeposited: true,
        totalCommissionEarned: true,
        totalWithdrawn: true,
      },
    }),
    prisma.clientAccount.count(),
    prisma.clientAccount.count({
      where: { status: "active", isActive: true, isBlocked: false },
    }),
    prisma.clientAccount.count({
      where: { OR: [{ status: "blocked" }, { isBlocked: true }] },
    }),
    prisma.clientAccount.aggregate({ _sum: { balance: true } }),
    prisma.topUpRequest.groupBy({
      by: ["status"],
      _count: true,
      _sum: { requestedAmount: true },
    }),
    prisma.paymentConfirmation.groupBy({
      by: ["status"],
      _count: { _all: true },
      _sum: { amountPaid: true },
    }),
    prisma.paymentConfirmation.findMany({
      where: { status: "APPROVED", createdAt: { gte: fourteenDaysAgo } },
      select: { amountPaid: true, createdAt: true },
    }),
    prisma.clientTransaction.groupBy({
      by: ["status"],
      _count: { _all: true },
      _sum: {
        requestedAmount: true,
        approvedAmount: true,
        commissionAmount: true,
      },
    }),
    prisma.clientTransaction.findMany({
      where: { createdAt: { gte: fourteenDaysAgo } },
      select: {
        requestedAmount: true,
        approvedAmount: true,
        commissionAmount: true,
        createdAt: true,
      },
    }),
    prisma.vendorWithdrawal.groupBy({
      by: ["status"],
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.clientWithdrawal.findMany({
      where: {
        status: {
          in: ["APPROVED", "PAYMENT_SENT_BY_ADMIN", "PENDING_ADMIN_PAYMENT"],
        },
      },
      select: {
        status: true,
        amount: true,
        financialSettlement: true,
        adminPaymentDetails: true,
      },
    }),
    prisma.vendorTier.count({ where: { isActive: true } }),
    prisma.fcfsQueue.count({ where: { isActive: true } }),
    prisma.clientTransaction.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: {
        client: { select: { id: true, firstName: true, lastName: true, email: true } },
        vendor: { select: { id: true, firstName: true, lastName: true, currentTierDisplayName: true } },
      },
    }),
    prisma.vendor.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        verificationStatus: true,
        isActive: true,
        currentTierDisplayName: true,
        createdAt: true,
      },
    }),
    prisma.topUpRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      include: {
        vendor: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    }),
    getEnrichedAuditLogs({ page: 1, limit: 8 }),
  ]);

  const vendors = {
    total: 0,
    approved: 0,
    pending: 0,
    rejected: 0,
    active: 0,
  };
  for (const grp of vendorsGrouped) {
    const cnt = grp._count._all;
    vendors.total += cnt;
    if (grp.verificationStatus === "approved") vendors.approved += cnt;
    else if (grp.verificationStatus === "pending") vendors.pending += cnt;
    else if (grp.verificationStatus === "rejected") vendors.rejected += cnt;
    if (grp.isActive) vendors.active += cnt;
  }

  let topUpPending = 0;
  let topUpAwaitingPayment = 0;
  let topUpCompleted = 0;
  let topUpTotalCount = 0;
  for (const grp of topUpsGrouped) {
    topUpTotalCount += grp._count;
    if (grp.status === "PENDING_ADMIN_RESPONSE") topUpPending += grp._count;
    else if (grp.status === "AWAITING_PAYMENT") topUpAwaitingPayment += grp._count;
    else if (grp.status === "COMPLETED" || grp.status === "APPROVED") {
      topUpCompleted += grp._count;
    }
  }

  let confirmationsPending = 0;
  let confirmationsApproved = 0;
  let confirmationsApprovedVolume = 0;
  for (const grp of confirmationsGrouped) {
    const cnt = grp._count._all;
    if (grp.status === "PAYMENT_SUBMITTED") confirmationsPending += cnt;
    else if (grp.status === "APPROVED") {
      confirmationsApproved += cnt;
      confirmationsApprovedVolume += Number(grp._sum.amountPaid ?? 0);
    }
  }

  let txTotalCount = 0;
  let txApprovedCount = 0;
  let txPendingCount = 0;
  let txRejectedCount = 0;
  let txRequestedVolume = 0;
  let txApprovedVolume = 0;
  let txCommissionTotal = 0;

  for (const grp of clientTxGrouped) {
    const cnt = grp._count._all;
    txTotalCount += cnt;
    txRequestedVolume += Number(grp._sum.requestedAmount ?? 0);
    txApprovedVolume += Number(grp._sum.approvedAmount ?? 0);
    txCommissionTotal += Number(grp._sum.commissionAmount ?? 0);
    if (["APPROVED", "COMPLETED", "PAYMENT_CONFIRMED"].includes(grp.status)) {
      txApprovedCount += cnt;
    } else if (["REJECTED", "FAILED", "CANCELLED"].includes(grp.status)) {
      txRejectedCount += cnt;
    } else {
      txPendingCount += cnt;
    }
  }

  let realProfit = 0;
  let pendingProfit = 0;
  let clientWithdrawPending = 0;
  let clientWithdrawApprovedVol = 0;

  for (const cw of activeClientWithdrawals) {
    const fs = (cw.financialSettlement ?? {}) as Record<string, unknown>;
    const apd = (cw.adminPaymentDetails ?? {}) as Record<string, unknown>;
    const adminComm = Number(
      fs.adminCommissionDeducted ?? apd.adminCommission ?? 0
    );
    if (cw.status === "APPROVED") {
      realProfit += adminComm;
      clientWithdrawApprovedVol += Number(cw.amount ?? 0);
    } else if (cw.status === "PAYMENT_SENT_BY_ADMIN") {
      pendingProfit += adminComm;
    } else if (cw.status === "PENDING_ADMIN_PAYMENT") {
      clientWithdrawPending += 1;
    }
  }

  let vendorWithdrawPending = 0;
  let vendorWithdrawApprovedVol = 0;
  for (const grp of vendorWithdrawalsGrouped) {
    if (grp.status === "PENDING_ADMIN_PAYMENT") {
      vendorWithdrawPending += grp._count._all;
    } else if (grp.status === "APPROVED") {
      vendorWithdrawApprovedVol += Number(grp._sum.amount ?? 0);
    }
  }

  // Build 14-day timeline series from bounded 14-day PG records
  const seriesMap = new Map<
    string,
    { date: string; orderVolume: number; topUpVolume: number; commission: number }
  >();
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    seriesMap.set(key, {
      date: key,
      orderVolume: 0,
      topUpVolume: 0,
      commission: 0,
    });
  }

  for (const t of recentClientTx) {
    const key = t.createdAt.toISOString().slice(0, 10);
    const bucket = seriesMap.get(key);
    if (bucket) {
      bucket.orderVolume += Number(t.approvedAmount || t.requestedAmount || 0);
      bucket.commission += Number(t.commissionAmount ?? 0);
    }
  }

  for (const c of recentApprovedConfirmations) {
    const key = c.createdAt.toISOString().slice(0, 10);
    const bucket = seriesMap.get(key);
    if (bucket) {
      bucket.topUpVolume += Number(c.amountPaid ?? 0);
    }
  }

  return {
    vendors,
    vendorWallets: {
      totalBalance: Number((vendorWalletsAgg._sum.balance ?? 0).toFixed(2)),
      totalLocked: Number((vendorWalletsAgg._sum.lockedBalance ?? 0).toFixed(2)),
      totalTopUpVolume: Number(
        (vendorWalletsAgg._sum.totalDeposited ?? 0).toFixed(2)
      ),
      totalCommissionEarned: Number(
        (vendorWalletsAgg._sum.totalCommissionEarned ?? 0).toFixed(2)
      ),
      totalWithdrawn: Number(
        (vendorWalletsAgg._sum.totalWithdrawn ?? 0).toFixed(2)
      ),
    },
    clients: {
      total: clientsTotal,
      active: clientsActive,
      blocked: clientsBlocked,
      totalBalance: Number((clientsWalletAgg._sum.balance ?? 0).toFixed(2)),
    },
    topUps: {
      total: topUpTotalCount,
      pendingAdminResponse: topUpPending,
      awaitingPayment: topUpAwaitingPayment,
      completed: topUpCompleted,
    },
    confirmations: {
      pendingVerification: confirmationsPending,
      approved: confirmationsApproved,
      approvedVolume: Number(confirmationsApprovedVolume.toFixed(2)),
    },
    transactions: {
      total: txTotalCount,
      approved: txApprovedCount,
      pending: txPendingCount,
      rejected: txRejectedCount,
      requestedVolume: Number(txRequestedVolume.toFixed(2)),
      approvedVolume: Number(txApprovedVolume.toFixed(2)),
      commissionDistributed: Number(txCommissionTotal.toFixed(2)),
    },
    withdrawals: {
      vendorPending: vendorWithdrawPending,
      vendorApprovedVolume: Number(vendorWithdrawApprovedVol.toFixed(2)),
      clientPending: clientWithdrawPending,
      clientApprovedVolume: Number(clientWithdrawApprovedVol.toFixed(2)),
    },
    profits: {
      realizedProfit: Number(realProfit.toFixed(2)),
      pendingProfit: Number(pendingProfit.toFixed(2)),
      totalProfit: Number((realProfit + pendingProfit).toFixed(2)),
    },
    platform: {
      activeTiers: tiersCount,
      activeFcfsQueueSize: fcfsActiveCount,
    },
    timeline: Array.from(seriesMap.values()).map((row) => ({
      ...row,
      orderVolume: Number(row.orderVolume.toFixed(2)),
      topUpVolume: Number(row.topUpVolume.toFixed(2)),
      commission: Number(row.commission.toFixed(2)),
    })),
    recentOrders,
    recentVendors,
    recentTopUps,
    recentAuditLogs: auditResult.logs,
  };
};

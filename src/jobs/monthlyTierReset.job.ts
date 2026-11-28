import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import {
  finalizeMonthlyCycle,
  getKolkataDate,
  getOrCreateMonthlyRecord,
} from "../services/tierCalculation.service.js";

let schedulerInterval: ReturnType<typeof setInterval> | null = null;
let lastClosedMonthKey: string | null = null;

export const runMonthlyResetJob = async (
  manualYear: number | null = null,
  manualMonth: number | null = null
) => {
  const nowKolkata = getKolkataDate();
  let targetYear = manualYear;
  let targetMonth = manualMonth;

  if (!targetYear || !targetMonth) {
    if (nowKolkata.month === 1) {
      targetYear = nowKolkata.year - 1;
      targetMonth = 12;
    } else {
      targetYear = nowKolkata.year;
      targetMonth = nowKolkata.month - 1;
    }
  }

  const monthKey = `${targetYear}-${targetMonth}`;
  const result = await finalizeMonthlyCycle(targetYear, targetMonth);

  const activeVendors = await prisma.vendor.findMany({
    where: { isActive: true },
    select: { id: true },
  });

  for (const vendor of activeVendors) {
    await getOrCreateMonthlyRecord(vendor.id, nowKolkata.year, nowKolkata.month);
  }

  lastClosedMonthKey = monthKey;
  return result;
};

export const startMonthlyTierScheduler = (): void => {
  if (env.nodeEnv === "test" || schedulerInterval) return;

  schedulerInterval = setInterval(() => {
    void (async () => {
      try {
        const nowKolkata = getKolkataDate();
        if (nowKolkata.day === 1 && nowKolkata.hour === 0) {
          let prevYear = nowKolkata.year;
          let prevMonth = nowKolkata.month - 1;
          if (prevMonth === 0) {
            prevMonth = 12;
            prevYear -= 1;
          }
          const monthKey = `${prevYear}-${prevMonth}`;
          if (lastClosedMonthKey !== monthKey) {
            await runMonthlyResetJob(prevYear, prevMonth);
          }
        }
      } catch (error) {
        console.error("[MonthlyTierResetJob] Scheduler tick failed:", error);
      }
    })();
  }, 60_000);

  // Prevent this periodic timer from blocking graceful process exit.
  schedulerInterval.unref?.();
};

export const stopMonthlyTierScheduler = (): void => {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
};

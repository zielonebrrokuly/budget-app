import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Pełny zrzut bazy. Przy dokładaniu nowej tabeli DOPISZ JĄ TUTAJ — inaczej
// backup cicho ją pomija i przeniesienie apki na nowy serwer gubi te dane.
export async function GET() {
  const [transactions, categories, transactionAudits, plannedExpenses, settings, habits, habitEntries] =
    await Promise.all([
      prisma.transaction.findMany(),
      prisma.category.findMany(),
      prisma.transactionAudit.findMany(),
      prisma.plannedExpense.findMany(),
      prisma.setting.findMany(),
      prisma.habit.findMany(),
      prisma.habitEntry.findMany(),
    ]);

  const dump = {
    transactions,
    categories,
    transactionAudits,
    plannedExpenses,
    settings,
    habits,
    habitEntries,
  };
  const dateStr = new Date().toISOString().slice(0, 10);

  return new NextResponse(JSON.stringify(dump, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="budzet-backup-${dateStr}.json"`,
    },
  });
}

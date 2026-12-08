import { prisma } from "./prisma";
import { DASHBOARD_SECTIONS, DASHBOARD_SECTION_ORDER_KEY, type DashboardSectionId } from "./dashboardSections";
import { FOOD_BUDGET_CATEGORY } from "./foodBudget";
import { TILE_KEYS, type TileKey } from "./tiles";
import { RECENT_TRANSACTIONS_LIMIT_KEY, DEFAULT_RECENT_TRANSACTIONS_LIMIT } from "./recentTransactions";
import { MONTHLY_LIMIT_KEY } from "./monthlyLimit";

export async function getDashboardSectionOrder(): Promise<DashboardSectionId[]> {
  const setting = await prisma.setting.findUnique({ where: { key: DASHBOARD_SECTION_ORDER_KEY } });
  if (!setting) return [...DASHBOARD_SECTIONS];

  try {
    const parsed: unknown = JSON.parse(setting.value);
    if (!Array.isArray(parsed)) return [...DASHBOARD_SECTIONS];
    const valid = parsed.filter((id): id is DashboardSectionId =>
      (DASHBOARD_SECTIONS as readonly string[]).includes(id),
    );
    const missing = DASHBOARD_SECTIONS.filter((id) => !valid.includes(id));
    return [...valid, ...missing];
  } catch {
    return [...DASHBOARD_SECTIONS];
  }
}

export async function getTileVisibility(): Promise<Record<TileKey, boolean>> {
  const rows = await prisma.setting.findMany({
    where: { key: { in: TILE_KEYS.map((k) => `tile_${k}`) } },
  });
  const overrides = new Map(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(
    TILE_KEYS.map((k) => [k, overrides.get(`tile_${k}`) !== "off"]),
  ) as Record<TileKey, boolean>;
}

export type CategoryWithParent = {
  id: string;
  name: string;
  parentId: string | null;
  parentName: string | null;
};

// Zwraca kategorie posortowane tak, że po każdej kategorii głównej od razu
// następują jej podkategorie (kolejność tworzenia w obu grupach) — wygodne
// zarówno do wyświetlania listy, jak i budowania <optgroup>/wierszy z podsumą.
export async function getCategories(type: "EXPENSE" | "INCOME"): Promise<CategoryWithParent[]> {
  const rows = await prisma.category.findMany({
    where: { type },
    orderBy: { createdAt: "asc" },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const childrenByParent = new Map<string, typeof rows>();
  for (const r of rows) {
    if (r.parentId) {
      if (!childrenByParent.has(r.parentId)) childrenByParent.set(r.parentId, []);
      childrenByParent.get(r.parentId)!.push(r);
    }
  }
  const ordered: typeof rows = [];
  for (const r of rows) {
    if (r.parentId) continue;
    ordered.push(r, ...(childrenByParent.get(r.id) ?? []));
  }
  return ordered.map((r) => ({
    id: r.id,
    name: r.name,
    parentId: r.parentId,
    parentName: r.parentId ? (byId.get(r.parentId)?.name ?? null) : null,
  }));
}

export async function getCategoryNames(type: "EXPENSE" | "INCOME") {
  const categories = await getCategories(type);
  return categories.map((c) => c.name);
}

export async function getTransactionAudits(filter: {
  type?: "EXPENSE" | "INCOME";
  action?: "UPDATED" | "DELETED";
} = {}) {
  return prisma.transactionAudit.findMany({
    where: {
      ...(filter.type ? { type: filter.type } : {}),
      ...(filter.action ? { action: filter.action } : {}),
    },
    orderBy: { changedAt: "desc" },
    take: 200,
  });
}

function monthRange(year: number, month: number) {
  return { start: new Date(year, month, 1), end: new Date(year, month + 1, 1) };
}

export async function getMonthTotals(year: number, month: number) {
  const { start, end } = monthRange(year, month);
  const [incomeAgg, expenseAgg] = await Promise.all([
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { type: "INCOME", date: { gte: start, lt: end } },
    }),
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { type: "EXPENSE", date: { gte: start, lt: end } },
    }),
  ]);
  const income = incomeAgg._sum.amount ?? 0;
  const expense = expenseAgg._sum.amount ?? 0;
  return { income, expense, savings: income - expense };
}

export async function getRunningBalance(year: number, throughMonth: number) {
  const start = new Date(year, 0, 1);
  const end = new Date(year, throughMonth + 1, 1);
  const [incomeAgg, expenseAgg] = await Promise.all([
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { type: "INCOME", date: { gte: start, lt: end } },
    }),
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { type: "EXPENSE", date: { gte: start, lt: end } },
    }),
  ]);
  return (incomeAgg._sum.amount ?? 0) - (expenseAgg._sum.amount ?? 0);
}

// Podział na kategorie za dany miesiąc. Kwoty z podkategorii są doliczane do
// kategorii nadrzędnej — wykres pokazuje tylko kategorie główne.
export async function getCategoryBreakdown(
  year: number,
  month: number,
  type: "EXPENSE" | "INCOME",
) {
  const { start, end } = monthRange(year, month);
  const [rows, categories] = await Promise.all([
    prisma.transaction.groupBy({
      by: ["category"],
      where: { type, date: { gte: start, lt: end } },
      _sum: { amount: true },
    }),
    prisma.category.findMany({ where: { type }, select: { id: true, name: true, parentId: true } }),
  ]);

  const nameById = new Map(categories.map((c) => [c.id, c.name]));
  const parentNameOf = new Map<string, string>();
  for (const c of categories) {
    const parentName = c.parentId ? nameById.get(c.parentId) : undefined;
    if (parentName) parentNameOf.set(c.name, parentName);
  }

  const totals = new Map<string, number>();
  for (const r of rows) {
    const key = parentNameOf.get(r.category) ?? r.category;
    totals.set(key, (totals.get(key) ?? 0) + (r._sum.amount ?? 0));
  }

  return Array.from(totals, ([category, amount]) => ({ category, amount })).sort(
    (a, b) => b.amount - a.amount,
  );
}

// `type` pominiete = wydatki i przychody razem (polaczona lista).
export async function getTransactions(
  type: "EXPENSE" | "INCOME" | undefined,
  year: number,
  month?: number,
  category?: string,
) {
  const { start, end } =
    month === undefined
      ? { start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1) }
      : monthRange(year, month);

  return prisma.transaction.findMany({
    where: {
      ...(type ? { type } : {}),
      date: { gte: start, lt: end },
      ...(category ? { category } : {}),
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
}

export async function getAvailableYears() {
  const rows = await prisma.transaction.findMany({ select: { date: true } });
  const years = new Set(rows.map((r) => r.date.getFullYear()));
  years.add(new Date().getFullYear());
  return Array.from(years).sort((a, b) => b - a);
}

export async function getPlannedExpenses(year: number, month: number) {
  return prisma.plannedExpense.findMany({
    where: { year, month },
    orderBy: { createdAt: "asc" },
  });
}

// Stan karty na jedzenie w danym miesiącu: ile doładowano (suma wydatków
// Jedzenie), ile z tego poszło na zakupy odhaczone jako „z karty jedzenie",
// i ile zostało.
export async function getFoodCard(year: number, month: number) {
  const { start, end } = monthRange(year, month);
  const [pool, used] = await Promise.all([
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: {
        type: "EXPENSE",
        category: FOOD_BUDGET_CATEGORY,
        date: { gte: start, lt: end },
      },
    }),
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: {
        type: "EXPENSE",
        deductedFromFood: true,
        date: { gte: start, lt: end },
      },
    }),
  ]);

  // Odjęcia POMNIEJSZAJĄ wpisy Jedzenie, więc ich suma to już stan po odjęciach.
  // Pierwotne doładowanie odtwarzamy jako „to, co zostało + to, co zeszło".
  const remaining = Math.round((pool._sum.amount ?? 0) * 100) / 100;
  const spent = Math.round((used._sum.amount ?? 0) * 100) / 100;
  return { remaining, spent, loaded: Math.round((remaining + spent) * 100) / 100 };
}

export type CategoryMonthTransaction = {
  id: string;
  date: Date;
  amount: number;
  description: string | null;
};

export async function getYearlyCategoryDetails(
  year: number,
  type: "EXPENSE" | "INCOME",
) {
  const start = new Date(year, 0, 1);
  const end = new Date(year + 1, 0, 1);
  const rows = await prisma.transaction.findMany({
    where: { type, date: { gte: start, lt: end } },
    select: { id: true, category: true, amount: true, date: true, description: true },
    orderBy: { date: "asc" },
  });

  const table = new Map<
    string,
    { values: number[]; transactions: CategoryMonthTransaction[][] }
  >();

  for (const row of rows) {
    if (!table.has(row.category)) {
      table.set(row.category, {
        values: new Array(12).fill(0),
        transactions: Array.from({ length: 12 }, () => []),
      });
    }
    const entry = table.get(row.category)!;
    const month = row.date.getMonth();
    entry.values[month] += row.amount;
    entry.transactions[month].push({
      id: row.id,
      date: row.date,
      amount: row.amount,
      description: row.description,
    });
  }
  return table;
}

export async function getRecentTransactionsLimit(): Promise<number> {
  const setting = await prisma.setting.findUnique({
    where: { key: RECENT_TRANSACTIONS_LIMIT_KEY },
  });
  const parsed = setting ? Number(setting.value) : NaN;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_RECENT_TRANSACTIONS_LIMIT;
}

export async function getRecentTransactions(limit: number) {
  return prisma.transaction.findMany({
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: limit,
  });
}

export async function getHabits(includeArchived = false) {
  return prisma.habit.findMany({
    where: includeArchived ? {} : { archived: false },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
}

/** Odhaczone dni w zakresie [from, to) — zwracamy zbiór kluczy na nawyk. */
export async function getHabitEntries(from: Date, to: Date) {
  const rows = await prisma.habitEntry.findMany({
    where: { date: { gte: from, lt: to } },
    select: { habitId: true, date: true },
  });

  const byHabit = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!byHabit.has(row.habitId)) byHabit.set(row.habitId, new Set());
    const m = String(row.date.getMonth() + 1).padStart(2, "0");
    const d = String(row.date.getDate()).padStart(2, "0");
    byHabit.get(row.habitId)!.add(`${row.date.getFullYear()}-${m}-${d}`);
  }
  return byHabit;
}

export async function getHabitYears() {
  const rows = await prisma.habitEntry.findMany({ select: { date: true } });
  const years = new Set(rows.map((r) => r.date.getFullYear()));
  years.add(new Date().getFullYear());
  return Array.from(years).sort((a, b) => b - a);
}

export type FrequentEntry = {
  type: string;
  category: string;
  description: string | null;
  amount: number;
  months: number;
};

// Szablony wyliczamy z historii zamiast kazac je zakladac recznie: bierzemy
// pary kategoria+opis, ktore wracaly w co najmniej trzech roznych miesiacach,
// i podpowiadamy ostatnia uzyta kwote.
export async function getFrequentEntries(limit = 6): Promise<FrequentEntry[]> {
  const from = new Date();
  from.setMonth(from.getMonth() - 6);

  const rows = await prisma.transaction.findMany({
    where: { date: { gte: from } },
    select: { type: true, category: true, description: true, amount: true, date: true },
    orderBy: { date: "desc" },
  });

  const grupy = new Map<
    string,
    { type: string; category: string; description: string | null; amount: number; months: Set<string> }
  >();

  for (const r of rows) {
    const key = `${r.type}|${r.category}|${r.description ?? ""}`;
    const miesiac = `${r.date.getFullYear()}-${r.date.getMonth()}`;
    const istnieje = grupy.get(key);
    if (istnieje) {
      istnieje.months.add(miesiac);
    } else {
      // Rows ida od najnowszych, wiec pierwsza napotkana kwota to ostatnia uzyta.
      grupy.set(key, {
        type: r.type,
        category: r.category,
        description: r.description,
        amount: r.amount,
        months: new Set([miesiac]),
      });
    }
  }

  return Array.from(grupy.values())
    .filter((g) => g.months.size >= 3)
    .sort((a, b) => b.months.size - a.months.size)
    .slice(0, limit)
    .map((g) => ({
      type: g.type,
      category: g.category,
      description: g.description,
      amount: g.amount,
      months: g.months.size,
    }));
}

export async function getMonthlyLimit(): Promise<number | null> {
  const row = await prisma.setting.findUnique({ where: { key: MONTHLY_LIMIT_KEY } });
  const parsed = row ? Number(row.value) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function getQuickEntries() {
  return prisma.quickEntry.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
}

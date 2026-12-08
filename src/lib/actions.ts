"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "./prisma";
import { DASHBOARD_SECTION_ORDER_KEY, type DashboardSectionId } from "./dashboardSections";
import { FOOD_BUDGET_CATEGORY } from "./foodBudget";
import { TILE_KEYS } from "./tiles";
import { RECENT_TRANSACTIONS_LIMIT_KEY } from "./recentTransactions";
import { MONTHLY_LIMIT_KEY } from "./monthlyLimit";
import { evalAmount } from "./calc";

export type ActionState = { error?: string; success?: boolean };

function parseAmount(value: FormDataEntryValue | null): number {
  // Akceptuje też działania (np. 84/2, 40+15,50) — patrz src/lib/calc.ts.
  const amount = evalAmount(String(value ?? ""));
  if (amount === null || amount <= 0) {
    throw new Error("Podaj poprawną kwotę większą od zera.");
  }
  return amount;
}

function parseDate(value: FormDataEntryValue | null): Date {
  const raw = String(value ?? "");
  const date = raw ? new Date(raw) : new Date();
  if (Number.isNaN(date.getTime())) throw new Error("Podaj poprawną datę.");
  return date;
}

function parseType(value: FormDataEntryValue | null): "EXPENSE" | "INCOME" {
  if (value === "EXPENSE" || value === "INCOME") return value;
  throw new Error("Nieprawidłowy typ transakcji.");
}

async function assertCategoryExists(type: "EXPENSE" | "INCOME", category: string) {
  const found = await prisma.category.findFirst({ where: { type, name: category } });
  if (!found) throw new Error("Wybierz poprawną kategorię.");
}

function revalidateAll() {
  revalidatePath("/");
  revalidatePath("/transakcje/wydatki");
  revalidatePath("/transakcje/przychody");
  revalidatePath("/transakcje/historia");
  revalidatePath("/podsumowanie");
  revalidatePath("/ustawienia/kategorie");
}

// Wydatek w kategorii Jedzenie JEST doładowaniem karty, więc nie może sam z
// siebie schodzić — inaczej doładowanie zjadałoby samo siebie.
const isFoodTopUp = (category: string) => category === FOOD_BUDGET_CATEGORY;

// Odejmuje `amount` od budżetu Jedzenie w danym miesiącu (albo od 1000, gdy brak wpisu).
function monthBoundsUtc(date: Date) {
  return {
    start: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)),
    end: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)),
  };
}

/** Doładowania karty w danym miesiącu, od najstarszego — w takiej kolejności są zjadane. */
async function foodTopUps(date: Date) {
  const { start, end } = monthBoundsUtc(date);
  return prisma.transaction.findMany({
    where: {
      type: "EXPENSE",
      category: FOOD_BUDGET_CATEGORY,
      date: { gte: start, lt: end },
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
}

export async function foodRemaining(date: Date) {
  const rows = await foodTopUps(date);
  return Math.round(rows.reduce((sum, r) => sum + r.amount, 0) * 100) / 100;
}

async function setAmountWithAudit(row: { id: string; type: string; date: Date; amount: number; category: string; description: string | null }, amount: number) {
  await prisma.$transaction([
    prisma.transactionAudit.create({
      data: {
        transactionId: row.id,
        action: "UPDATED",
        type: row.type,
        oldDate: row.date,
        oldAmount: row.amount,
        oldCategory: row.category,
        oldDescription: row.description,
        newDate: row.date,
        newAmount: amount,
        newCategory: row.category,
        newDescription: row.description,
      },
    }),
    prisma.transaction.update({ where: { id: row.id }, data: { amount } }),
  ]);
}

// Zdejmuje `amount` z doładowań karty, zaczynając od najstarszego; gdy jedno się
// wyczerpie, bierze z następnego. Ujemna kwota oddaje pieniądze (cofnięcie
// odhaczenia) — wraca do NAJNOWSZEGO doładowania, bo nie wiemy, z których
// dokładnie zeszła; suma na karcie zgadza się tak czy tak.
function brakNaKarcie(remaining: number) {
  return remaining <= 0
    ? "Na karcie jedzenie nic nie zostało w tym miesiącu — najpierw dodaj doładowanie (wydatek w kategorii Jedzenie)."
    : `Na karcie jedzenie zostało ${remaining.toFixed(2).replace(".", ",")} zł — zmniejsz kwotę albo dodaj doładowanie.`;
}

async function consumeFoodBudget(date: Date, amount: number) {
  const rows = await foodTopUps(date);

  if (amount < 0) {
    const target = rows[rows.length - 1];
    if (target) {
      await setAmountWithAudit(target, Math.round((target.amount - amount) * 100) / 100);
      return;
    }
    // Nie ma do czego oddać (np. doładowanie zostało w międzyczasie usunięte) —
    // tworzymy je z powrotem, żeby pieniądze nie wyparowały z karty.
    await assertCategoryExists("EXPENSE", FOOD_BUDGET_CATEGORY);
    await prisma.transaction.create({
      data: {
        type: "EXPENSE",
        category: FOOD_BUDGET_CATEGORY,
        description: "Zwrot na kartę",
        amount: Math.round(-amount * 100) / 100,
        date: monthBoundsUtc(date).start,
      },
    });
    return;
  }

  let left = amount;
  for (const row of rows) {
    if (left <= 0) break;
    const take = Math.min(row.amount, left);
    if (take <= 0) continue;
    await setAmountWithAudit(row, Math.round((row.amount - take) * 100) / 100);
    left = Math.round((left - take) * 100) / 100;
  }
}

export async function createTransaction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const type = parseType(formData.get("type"));
    const category = String(formData.get("category") ?? "");
    await assertCategoryExists(type, category);

    const amount = parseAmount(formData.get("amount"));
    const date = parseDate(formData.get("date"));
    const description = String(formData.get("description") ?? "").trim() || null;

    // Checkbox „Odejmij z karty jedzenie" — obniża budżet Jedzenie o kwotę tego wydatku.
    const deductFromFood =
      !!formData.get("deductFromFood") &&
      type === "EXPENSE" &&
      !isFoodTopUp(category);

    // Sprawdzamy PRZED zapisem — inaczej wpis by powstał, a odjęcie się nie udało.
    if (deductFromFood) {
      const remaining = await foodRemaining(date);
      if (amount > remaining) return { error: brakNaKarcie(remaining) };
    }

    await prisma.transaction.create({
      data: { type, category, amount, date, description, deductedFromFood: deductFromFood },
    });

    if (deductFromFood) {
      await consumeFoodBudget(date, amount);
    }

    revalidateAll();
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function updateTransaction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const id = String(formData.get("id") ?? "");
    if (!id) return { error: "Brak identyfikatora transakcji." };

    const existing = await prisma.transaction.findUnique({ where: { id } });
    if (!existing) return { error: "Nie znaleziono transakcji." };

    const type = parseType(formData.get("type"));
    const category = String(formData.get("category") ?? "");
    await assertCategoryExists(type, category);

    const amount = parseAmount(formData.get("amount"));
    const date = parseDate(formData.get("date"));
    const description = String(formData.get("description") ?? "").trim() || null;

    // Checkbox „Odejmij z karty jedzenie" — stan zapisany na transakcji (deductedFromFood),
    // żeby przy ponownej edycji było widać czy dany wydatek już obniżył budżet Jedzenie.
    const wasDeducted = existing.deductedFromFood;
    const nowDeducted =
      !!formData.get("deductFromFood") &&
      type === "EXPENSE" &&
      !isFoodTopUp(category);

    // Przy edycji stara kwota najpierw wraca na kartę, więc liczy się do limitu.
    if (nowDeducted) {
      const remaining = await foodRemaining(date);
      const zwracane =
        wasDeducted && existing.date.getUTCMonth() === date.getUTCMonth() ? existing.amount : 0;
      if (amount > remaining + zwracane) return { error: brakNaKarcie(remaining + zwracane) };
    }

    await prisma.$transaction([
      prisma.transactionAudit.create({
        data: {
          transactionId: existing.id,
          action: "UPDATED",
          type: existing.type,
          oldDate: existing.date,
          oldAmount: existing.amount,
          oldCategory: existing.category,
          oldDescription: existing.description,
          newDate: date,
          newAmount: amount,
          newCategory: category,
          newDescription: description,
        },
      }),
      prisma.transaction.update({
        where: { id },
        data: { category, amount, date, description, deductedFromFood: nowDeducted },
      }),
    ]);

    // Odwróć starą kwotę (jeśli była odjęta), zastosuj nową (jeśli ma być odjęta) —
    // pokrywa też przypadek "checkbox nadal zaznaczony, ale kwota/data się zmieniły".
    if (wasDeducted) {
      await consumeFoodBudget(existing.date, -existing.amount);
    }
    if (nowDeducted) {
      await consumeFoodBudget(date, amount);
    }

    revalidateAll();
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function deleteTransaction(id: string) {
  const existing = await prisma.transaction.findUnique({ where: { id } });
  if (!existing) return;

  await prisma.$transaction([
    prisma.transactionAudit.create({
      data: {
        transactionId: existing.id,
        action: "DELETED",
        type: existing.type,
        oldDate: existing.date,
        oldAmount: existing.amount,
        oldCategory: existing.category,
        oldDescription: existing.description,
      },
    }),
    prisma.transaction.delete({ where: { id } }),
  ]);

  // Wydatek schodził z karty jedzenie, więc po jego usunięciu kwota musi na nią
  // wrócić — inaczej karta zostaje trwale uszczuplona o coś, czego już nie ma.
  if (existing.deductedFromFood) {
    await consumeFoodBudget(existing.date, -existing.amount);
  }

  revalidateAll();
}

export async function createCategory(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const type = parseType(formData.get("type"));
    const name = String(formData.get("name") ?? "").trim();
    if (!name) return { error: "Podaj nazwę kategorii." };

    const existing = await prisma.category.findFirst({ where: { type, name } });
    if (existing) return { error: "Taka kategoria już istnieje." };

    // Kategoria nadrzędna (opcjonalna) — max. 2 poziomy: nie można wybrać
    // jako nadrzędnej kategorii, która sama już jest podkategorią.
    const parentIdRaw = String(formData.get("parentId") ?? "").trim();
    let parentId: string | null = null;
    if (parentIdRaw) {
      const parent = await prisma.category.findUnique({ where: { id: parentIdRaw } });
      if (!parent || parent.type !== type) return { error: "Nieprawidłowa kategoria nadrzędna." };
      if (parent.parentId) {
        return { error: "Kategoria nadrzędna nie może sama być podkategorią." };
      }
      parentId = parent.id;
    }

    await prisma.category.create({ data: { type, name, parentId } });

    revalidateAll();
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function renameCategory(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const id = String(formData.get("id") ?? "");
    const name = String(formData.get("name") ?? "").trim();
    if (!id) return { error: "Brak identyfikatora kategorii." };
    if (!name) return { error: "Podaj nazwę kategorii." };

    const category = await prisma.category.findUnique({ where: { id } });
    if (!category) return { error: "Nie znaleziono kategorii." };

    const duplicate = await prisma.category.findFirst({
      where: { type: category.type, name, NOT: { id } },
    });
    if (duplicate) return { error: "Taka kategoria już istnieje." };

    await prisma.$transaction([
      prisma.category.update({ where: { id }, data: { name } }),
      prisma.transaction.updateMany({
        where: { type: category.type, category: category.name },
        data: { category: name },
      }),
    ]);

    revalidateAll();
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function deleteCategory(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const id = String(formData.get("id") ?? "");
    if (!id) return { error: "Brak identyfikatora kategorii." };

    const category = await prisma.category.findUnique({ where: { id } });
    if (!category) return { error: "Nie znaleziono kategorii." };

    const childCount = await prisma.category.count({ where: { parentId: id } });
    if (childCount > 0) {
      return {
        error: `Nie można usunąć — ma ${childCount} podkategorii. Usuń je najpierw.`,
      };
    }

    const inUse = await prisma.transaction.count({
      where: { type: category.type, category: category.name },
    });
    if (inUse > 0) {
      return {
        error: `Nie można usunąć — ${inUse} transakcji używa tej kategorii.`,
      };
    }

    await prisma.category.delete({ where: { id } });

    revalidateAll();
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function updateTileVisibility(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await Promise.all(
      TILE_KEYS.map((key) => {
        const value = formData.get(key) ? "on" : "off";
        return prisma.setting.upsert({
          where: { key: `tile_${key}` },
          create: { key: `tile_${key}`, value },
          update: { value },
        });
      }),
    );

    revalidatePath("/");
    revalidatePath("/ustawienia/kafelki");
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function updateRecentTransactionsLimit(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const limit = Number(formData.get("limit"));
    if (!Number.isInteger(limit) || limit < 1) {
      return { error: "Podaj liczbę całkowitą większą od zera." };
    }

    await prisma.setting.upsert({
      where: { key: RECENT_TRANSACTIONS_LIMIT_KEY },
      create: { key: RECENT_TRANSACTIONS_LIMIT_KEY, value: String(limit) },
      update: { value: String(limit) },
    });

    revalidatePath("/");
    revalidatePath("/ustawienia/kafelki");
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function updateDashboardSectionOrder(order: DashboardSectionId[]) {
  await prisma.setting.upsert({
    where: { key: DASHBOARD_SECTION_ORDER_KEY },
    create: { key: DASHBOARD_SECTION_ORDER_KEY, value: JSON.stringify(order) },
    update: { value: JSON.stringify(order) },
  });
  revalidatePath("/");
}

export async function addPlannedExpense(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const year = Number(formData.get("year"));
    const month = Number(formData.get("month"));
    const name = String(formData.get("name") ?? "").trim();
    if (!name) return { error: "Podaj nazwę." };

    // Kwota jest opcjonalna — pozycja bez kwoty to zwykłe zadanie do odhaczenia.
    // Jeśli jednak coś wpisano, musi to być poprawna kwota.
    const rawAmount = String(formData.get("amount") ?? "").trim();
    const amount = rawAmount ? parseAmount(rawAmount) : null;

    await prisma.plannedExpense.create({ data: { year, month, name, amount } });

    revalidatePath("/");
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function togglePlannedExpensePaid(id: string, isPaid: boolean) {
  await prisma.plannedExpense.update({ where: { id }, data: { isPaid } });
  revalidatePath("/");
}

export async function deletePlannedExpense(id: string) {
  await prisma.plannedExpense.delete({ where: { id } });
  revalidatePath("/");
}

export async function createHabit(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const name = String(formData.get("name") ?? "").trim();
    if (!name) return { error: "Podaj nazwę nawyku." };

    const existing = await prisma.habit.findUnique({ where: { name } });
    if (existing) return { error: "Taki nawyk już istnieje." };

    const last = await prisma.habit.findFirst({ orderBy: { sortOrder: "desc" } });
    await prisma.habit.create({
      data: { name, sortOrder: (last?.sortOrder ?? -1) + 1 },
    });

    revalidatePath("/nawyki");
    revalidatePath("/ustawienia/nawyki");
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function renameHabit(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const id = String(formData.get("id") ?? "");
    const name = String(formData.get("name") ?? "").trim();
    if (!id) return { error: "Brak identyfikatora nawyku." };
    if (!name) return { error: "Podaj nazwę nawyku." };

    const duplicate = await prisma.habit.findFirst({ where: { name, NOT: { id } } });
    if (duplicate) return { error: "Taki nawyk już istnieje." };

    await prisma.habit.update({ where: { id }, data: { name } });

    revalidatePath("/nawyki");
    revalidatePath("/ustawienia/nawyki");
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

// Archiwizacja zamiast usuwania: nawyk znika z codziennej listy, ale odhaczone
// dni zostają, więc dasz radę wrócić do niego bez utraty historii.
export async function setHabitArchived(id: string, archived: boolean) {
  await prisma.habit.update({ where: { id }, data: { archived } });
  revalidatePath("/nawyki");
  revalidatePath("/ustawienia/nawyki");
}

export async function deleteHabit(id: string) {
  // Wpisy lecą kaskadą (onDelete: Cascade) — to jest nieodwracalne, dlatego
  // w interfejsie usuwanie stoi obok archiwizacji z licznikiem odhaczonych dni.
  await prisma.habit.delete({ where: { id } });
  revalidatePath("/nawyki");
  revalidatePath("/ustawienia/nawyki");
}

/** Odhaczenie/odznaczenie dnia. Brak wiersza = nieodhaczone. */
export async function toggleHabitEntry(habitId: string, dayIso: string) {
  const [y, m, d] = dayIso.split("-").map(Number);
  const date = new Date(y, m - 1, d);

  // Przyszłości nie odhaczamy — dzień jeszcze nie nastąpił.
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (date.getTime() > todayMidnight.getTime()) return;

  const existing = await prisma.habitEntry.findUnique({
    where: { habitId_date: { habitId, date } },
  });

  if (existing) {
    await prisma.habitEntry.delete({ where: { id: existing.id } });
  } else {
    await prisma.habitEntry.create({ data: { habitId, date } });
  }

  revalidatePath("/nawyki");
}

export async function setMonthlyLimit(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    // Własna nazwa pola: na stronie Ustawień jest już drugi formularz z „limit".
    const raw = String(formData.get("monthlyLimit") ?? "").trim();

    // Puste pole = wyłączenie limitu, a nie błąd — tak się go zdejmuje.
    if (!raw) {
      await prisma.setting.deleteMany({ where: { key: MONTHLY_LIMIT_KEY } });
      revalidateAll();
      return { success: true };
    }

    const limit = parseAmount(raw);
    if (limit <= 0) return { error: "Podaj kwotę większą od zera albo zostaw puste pole." };

    await prisma.setting.upsert({
      where: { key: MONTHLY_LIMIT_KEY },
      create: { key: MONTHLY_LIMIT_KEY, value: String(limit) },
      update: { value: String(limit) },
    });

    revalidateAll();
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

// ---------- Szybkie kategorie ----------

export async function createQuickEntry(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const type = parseType(formData.get("type"));
    const category = String(formData.get("category") ?? "").trim();
    if (!category) return { error: "Wybierz kategorię." };
    await assertCategoryExists(type, category);

    const description = String(formData.get("description") ?? "").trim() || null;

    // Kwota jest opcjonalna — skrót bez niej podstawia samą kategorię.
    const rawAmount = String(formData.get("amount") ?? "").trim();
    const amount = rawAmount ? parseAmount(rawAmount) : null;

    const last = await prisma.quickEntry.findFirst({ orderBy: { sortOrder: "desc" } });
    await prisma.quickEntry.create({
      data: { type, category, description, amount, sortOrder: (last?.sortOrder ?? -1) + 1 },
    });

    revalidateAll();
    revalidatePath("/ustawienia/szybkie");
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
  }
}

export async function deleteQuickEntry(id: string) {
  await prisma.quickEntry.delete({ where: { id } });
  revalidateAll();
  revalidatePath("/ustawienia/szybkie");
}

/** Dodaje skrót z gotowej podpowiedzi (lista „z historii" w Ustawieniach). */
export async function addQuickEntryFromHistory(entry: {
  type: string;
  category: string;
  description: string | null;
  amount: number | null;
}) {
  const type = entry.type === "INCOME" ? "INCOME" : "EXPENSE";
  await assertCategoryExists(type, entry.category);

  const istnieje = await prisma.quickEntry.findFirst({
    where: { type, category: entry.category, description: entry.description },
  });
  if (istnieje) return;

  const last = await prisma.quickEntry.findFirst({ orderBy: { sortOrder: "desc" } });
  await prisma.quickEntry.create({
    data: {
      type,
      category: entry.category,
      description: entry.description,
      amount: entry.amount,
      sortOrder: (last?.sortOrder ?? -1) + 1,
    },
  });

  revalidateAll();
  revalidatePath("/ustawienia/szybkie");
}

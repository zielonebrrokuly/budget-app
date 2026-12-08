"use client";

import { useMemo, useState } from "react";
import { PeriodFilter } from "@/components/PeriodFilter";
import { TransactionsList } from "@/components/TransactionsList";
import { type CategoryOption } from "@/components/CategorySelect";

type Transaction = {
  id: string;
  type: string;
  date: Date;
  amount: number;
  category: string;
  description: string | null;
  deductedFromFood: boolean;
};

const outlineBox = "bg-surface rounded-2xl p-5";

// Łączy pasek "Szukaj" (PeriodFilter) z listą transakcji: wpisywanie frazy zawęża
// listę NATYCHMIAST w przeglądarce (bez przeładowania strony), bo wszystkie transakcje
// za wybrany okres/kategorię są już wczytane. Rok/Miesiąc/Kategoria nadal wymagają
// prawdziwego przeładowania (inny zakres danych z serwera).
export function TransactionsSearch({
  basePath,
  years,
  year,
  month,
  filterCategories,
  category,
  advancedActive,
  transactions,
  expenseCategories,
  incomeCategories,
  activeType,
  searchClassName,
  listClassName,
}: {
  basePath: string;
  years: number[];
  year: number;
  month?: number;
  filterCategories?: CategoryOption[];
  category?: string;
  advancedActive?: boolean;
  transactions: Transaction[];
  expenseCategories: CategoryOption[];
  incomeCategories: CategoryOption[];
  /** Wybrany filtr rodzaju; pusty = wydatki i przychody razem. */
  activeType?: "EXPENSE" | "INCOME";
  searchClassName?: string;
  listClassName?: string;
}) {
  const [liveQuery, setLiveQuery] = useState("");
  // Filtr działa po stronie przeglądarki, tak jak szukanie — wszystkie wpisy za
  // dany okres są już wczytane, więc przełączenie jest natychmiastowe.
  const [onlyFood, setOnlyFood] = useState(false);

  const foodCount = useMemo(
    () => transactions.filter((t) => t.deductedFromFood).length,
    [transactions],
  );

  const filtered = useMemo(() => {
    const q = liveQuery.trim().toLowerCase();
    return transactions.filter((t) => {
      if (onlyFood && !t.deductedFromFood) return false;
      if (!q) return true;
      return (
        t.category.toLowerCase().includes(q) ||
        (t.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [transactions, liveQuery, onlyFood]);

  return (
    <>
      <div className={`${outlineBox} ${searchClassName ?? ""}`}>
        <PeriodFilter
          basePath={basePath}
          years={years}
          year={year}
          month={month}
          categories={filterCategories}
          category={category}
          advancedActive={advancedActive}
          activeType={activeType}
          liveQuery={liveQuery}
          onLiveQueryChange={setLiveQuery}
          onlyFood={onlyFood}
          onOnlyFoodChange={setOnlyFood}
          foodCount={foodCount}
        />
      </div>
      <div className={`${outlineBox} ${listClassName ?? ""}`}>
        <TransactionsList
          transactions={filtered}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
        />
      </div>
    </>
  );
}

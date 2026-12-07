import { TransactionRow } from "@/components/TransactionRow";
import { type CategoryOption } from "@/components/CategorySelect";
import { formatCurrency } from "@/lib/format";

type Transaction = {
  id: string;
  type: string;
  date: Date;
  amount: number;
  category: string;
  description: string | null;
  deductedFromFood: boolean;
};

export function TransactionsList({
  transactions,
  expenseCategories,
  incomeCategories,
}: {
  transactions: Transaction[];
  expenseCategories: CategoryOption[];
  incomeCategories: CategoryOption[];
}) {
  if (transactions.length === 0) {
    return (
      <p className="text-sm text-muted py-6 text-center">Brak transakcji w wybranym okresie.</p>
    );
  }

  // Lista bywa mieszana, więc jedna „Suma" byłaby myląca — rozbijamy na strony
  // i pokazujemy bilans, czyli to, co realnie zostało.
  let income = 0;
  let expense = 0;
  for (const t of transactions) {
    if (t.type === "INCOME") income += t.amount;
    else expense += t.amount;
  }
  const balance = income - expense;
  const mixed = income > 0 && expense > 0;

  return (
    <div className="flex flex-col gap-1">
      <div className="hidden sm:flex items-center gap-2 px-3 text-xs uppercase tracking-wide text-muted">
        <div className="flex-1 grid grid-cols-4 gap-2">
          <span>Data</span>
          <span>Kwota</span>
          <span>Kategoria</span>
          <span>Opis</span>
        </div>
        <span className="shrink-0 w-[92px]">Akcje</span>
      </div>
      <div className="flex flex-col gap-2">
        {transactions.map((t) => (
          <TransactionRow
            key={t.id}
            transaction={t}
            expenseCategories={expenseCategories}
            incomeCategories={incomeCategories}
          />
        ))}
      </div>

      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-3 pt-3 mt-2 border-t border-border text-sm">
        {mixed ? (
          <>
            <span className="text-muted">
              Przychody <span className="text-positive tabular-nums">{formatCurrency(income)}</span>
              {" · "}
              Wydatki <span className="text-foreground tabular-nums">{formatCurrency(expense)}</span>
            </span>
            <span className="text-muted">
              Bilans{" "}
              <span
                className={`font-semibold tabular-nums ${balance < 0 ? "text-negative" : "text-positive"}`}
              >
                {formatCurrency(balance)}
              </span>
            </span>
          </>
        ) : (
          <>
            <span className="text-muted">Suma</span>
            <span className="font-semibold text-foreground tabular-nums">
              {formatCurrency(income > 0 ? income : expense)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

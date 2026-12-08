"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  addQuickEntryFromHistory,
  createQuickEntry,
  deleteQuickEntry,
  type ActionState,
} from "@/lib/actions";
import { AmountInput } from "@/components/AmountInput";
import { CategorySelect, type CategoryOption } from "@/components/CategorySelect";
import { formatCurrency } from "@/lib/format";

const initialState: ActionState = {};

type QuickEntry = {
  id: string;
  type: string;
  category: string;
  description: string | null;
  amount: number | null;
};

type Podpowiedz = {
  type: string;
  category: string;
  description: string | null;
  amount: number | null;
};

export function QuickEntriesManager({
  entries,
  podpowiedzi,
  expenseCategories,
  incomeCategories,
}: {
  entries: QuickEntry[];
  /** Wpisy powtarzające się w historii — gotowe do dodania jednym kliknięciem. */
  podpowiedzi: Podpowiedz[];
  expenseCategories: CategoryOption[];
  incomeCategories: CategoryOption[];
}) {
  const [state, formAction, pending] = useActionState(createQuickEntry, initialState);
  const [type, setType] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.success) formRef.current?.reset();
  }, [state.success]);

  const categories = type === "INCOME" ? incomeCategories : expenseCategories;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        {entries.map((e) => (
          <div
            key={e.id}
            className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-surface-alt transition-colors"
          >
            <span
              className={`shrink-0 text-[11px] rounded-full px-1.5 py-0.5 ${
                e.type === "INCOME"
                  ? "bg-positive/15 text-positive"
                  : "bg-surface-alt text-muted"
              }`}
            >
              {e.type === "INCOME" ? "przychód" : "wydatek"}
            </span>
            <span className="flex-1 min-w-0 truncate text-sm text-foreground">
              {e.category}
              {e.description ? ` · ${e.description}` : ""}
            </span>
            <span className="shrink-0 text-sm text-muted tabular-nums">
              {e.amount !== null ? formatCurrency(e.amount) : "bez kwoty"}
            </span>
            <form action={deleteQuickEntry.bind(null, e.id)} className="shrink-0 flex">
              <button
                type="submit"
                aria-label={`Usuń skrót ${e.category}`}
                className="text-sm text-negative hover:opacity-80"
              >
                Usuń
              </button>
            </form>
          </div>
        ))}
        {entries.length === 0 && (
          <p className="text-sm text-muted py-2">
            Nie masz jeszcze żadnych skrótów — nad formularzem dodawania transakcji nie pojawi
            się więc żaden chip.
          </p>
        )}
      </div>

      <form ref={formRef} action={formAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="type" value={type} />

        <div className="flex gap-1 rounded-lg bg-surface-alt border border-border p-0.5">
          {(["EXPENSE", "INCOME"] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={type === t}
              onClick={() => setType(t)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                type === t ? "bg-accent text-white" : "text-muted hover:text-foreground"
              }`}
            >
              {t === "EXPENSE" ? "Wydatek" : "Przychód"}
            </button>
          ))}
        </div>

        <CategorySelect
          key={type}
          categories={categories}
          required
          placeholder="Kategoria"
          className="rounded-lg bg-surface-alt border border-border px-2.5 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <input
          type="text"
          name="description"
          placeholder="Opis (opc.)"
          className="flex-1 min-w-[110px] rounded-lg bg-surface-alt border border-border px-2.5 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <AmountInput
          placeholder="Kwota (opc.)"
          className="w-28 rounded-lg bg-surface-alt border border-border px-2.5 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-medium px-3 py-1.5 transition-colors"
        >
          {pending ? "Dodawanie…" : "Dodaj skrót"}
        </button>
      </form>
      {state.error && <p className="text-xs text-negative">{state.error}</p>}

      {podpowiedzi.length > 0 && (
        <div className="pt-4 border-t border-border">
          <h3 className="text-sm font-medium text-foreground mb-1">Z Twojej historii</h3>
          <p className="text-xs text-muted mb-3">
            Wpisy, które powtarzały się w ostatnich miesiącach. Kliknij, żeby zrobić z nich
            skrót — dopóki tego nie zrobisz, nie pojawiają się nigdzie poza tą listą.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {podpowiedzi.map((p) => (
              <form
                key={`${p.type}-${p.category}-${p.description ?? ""}`}
                action={addQuickEntryFromHistory.bind(null, p)}
              >
                <button
                  type="submit"
                  className="rounded-full border border-border bg-surface-alt px-2.5 py-1 text-xs text-muted hover:text-foreground hover:border-muted transition-colors"
                >
                  + {p.category}
                  {p.description ? ` · ${p.description}` : ""}
                  {p.amount !== null ? ` — ${p.amount} zł` : ""}
                </button>
              </form>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

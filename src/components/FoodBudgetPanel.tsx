import { formatCurrency } from "@/lib/format";

// Sam podgląd stanu karty. Doładowania nie ma tu osobno — robi się samo z
// bieżących wydatków: każdy wydatek w kategorii Jedzenie zasila kartę.
export function FoodBudgetPanel({
  remaining,
  spent,
  loaded,
}: {
  remaining: number;
  spent: number;
  loaded: number;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-muted">Karta jedzenie</span>
        <span
          className={`text-sm font-semibold tabular-nums ${remaining <= 0 ? "text-negative" : "text-foreground"}`}
        >
          {formatCurrency(remaining)}
        </span>
      </div>
      <p className="text-xs text-muted">
        Doładowano {formatCurrency(loaded)} · zeszło na inne zakupy {formatCurrency(spent)}
      </p>
    </div>
  );
}

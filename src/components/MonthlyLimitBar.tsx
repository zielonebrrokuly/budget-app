import { formatCurrency } from "@/lib/format";

// Pasek postępu wydatków względem limitu. Celowo nie blokuje dodawania — ma
// pokazać, gdzie jesteś, zanim miesiąc się skończy.
export function MonthlyLimitBar({ spent, limit }: { spent: number; limit: number }) {
  const procent = Math.round((spent / limit) * 100);
  const zostalo = Math.round((limit - spent) * 100) / 100;
  const przekroczony = zostalo < 0;
  const blisko = !przekroczony && procent >= 80;

  const kolor = przekroczony ? "bg-negative" : blisko ? "bg-warning" : "bg-accent";
  const tekst = przekroczony ? "text-negative" : blisko ? "text-warning" : "text-muted";

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-muted">Limit miesięczny</span>
        <span className={`text-sm font-medium tabular-nums ${tekst}`}>
          {procent}%
        </span>
      </div>

      <div
        className="h-2 w-full rounded-full bg-surface-alt overflow-hidden"
        role="progressbar"
        aria-valuenow={Math.min(procent, 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Wykorzystano ${procent} procent limitu`}
      >
        <div
          className={`h-full rounded-full transition-all ${kolor}`}
          style={{ width: `${Math.min(procent, 100)}%` }}
        />
      </div>

      <p className="text-xs text-muted tabular-nums">
        {formatCurrency(spent)} z {formatCurrency(limit)} ·{" "}
        {przekroczony ? (
          <span className="text-negative">ponad limit o {formatCurrency(-zostalo)}</span>
        ) : (
          <>zostało {formatCurrency(zostalo)}</>
        )}
      </p>
    </div>
  );
}

import { formatCurrency } from "@/lib/format";

// Kolory z motywu (--positive / --warning / --negative) rozpisane na składowe,
// żeby dało się je płynnie mieszać.
const ZIELONY = [61, 220, 154] as const;
const POMARANCZOWY = [224, 164, 88] as const;
const CZERWONY = [247, 106, 106] as const;

// Pomarańczowy wypada na 75%, a nie w połowie — przy 50% wykorzystania limitu
// ostrzeganie byłoby przedwczesne.
const PROG_POMARANCZOWEGO = 75;

function mieszaj(a: readonly number[], b: readonly number[], t: number) {
  const k = Math.min(1, Math.max(0, t));
  return a.map((v, i) => Math.round(v + (b[i] - v) * k));
}

/** Kolor paska: płynnie od zielonego przez pomarańczowy do czerwonego. */
function kolorPaska(procent: number) {
  const p = Math.min(100, Math.max(0, procent));
  const rgb =
    p <= PROG_POMARANCZOWEGO
      ? mieszaj(ZIELONY, POMARANCZOWY, p / PROG_POMARANCZOWEGO)
      : mieszaj(POMARANCZOWY, CZERWONY, (p - PROG_POMARANCZOWEGO) / (100 - PROG_POMARANCZOWEGO));
  return `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})`;
}

// Pasek postępu wydatków względem limitu. Celowo nie blokuje dodawania — ma
// pokazać, gdzie jesteś, zanim miesiąc się skończy.
export function MonthlyLimitBar({ spent, limit }: { spent: number; limit: number }) {
  const procent = Math.round((spent / limit) * 100);
  const zostalo = Math.round((limit - spent) * 100) / 100;
  const przekroczony = zostalo < 0;
  const kolor = kolorPaska(procent);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-muted">Limit miesięczny</span>
        <span className="text-sm font-medium tabular-nums" style={{ color: kolor }}>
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
          className="h-full rounded-full transition-all"
          style={{ width: `${Math.min(procent, 100)}%`, background: kolor }}
        />
      </div>

      <p className="text-xs text-muted tabular-nums">
        {formatCurrency(spent)} z {formatCurrency(limit)} ·{" "}
        {przekroczony ? (
          <span style={{ color: kolor }}>ponad limit o {formatCurrency(-zostalo)}</span>
        ) : (
          <>zostało {formatCurrency(zostalo)}</>
        )}
      </p>
    </div>
  );
}

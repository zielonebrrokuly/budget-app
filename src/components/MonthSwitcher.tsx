import Link from "next/link";
import { MONTH_NAMES } from "@/lib/categories";

const MONTH_SHORT = MONTH_NAMES.map((m) => m.slice(0, 3));

// Kontrolka segmentowa z przesuwanym suwakiem: podświetlenie to JEDEN element
// pozycjonowany transformem, a nie tło doklejane do aktywnego linku. Dzięki temu
// React zachowuje ten sam węzeł DOM przy zmianie miesiąca i CSS animuje przejazd.
// Siatka bez odstępów, bo suwak ma szerokość dokładnie jednego segmentu.
export function MonthSwitcher({
  selectedMonth,
  basePath = "/",
  year,
  years,
}: {
  selectedMonth: number;
  basePath?: string;
  /** Podaj razem z `years`, żeby dało się cofnąć do poprzedniego roku. */
  year?: number;
  years?: number[];
}) {
  // Rok trzymamy w linku tylko wtedy, gdy strona faktycznie go obsługuje —
  // inaczej dokładalibyśmy parametr, który i tak zostanie zignorowany.
  const href = (month: number, targetYear = year) =>
    targetYear === undefined
      ? `${basePath}?month=${month}`
      : `${basePath}?year=${targetYear}&month=${month}`;

  const sorted = years ? [...years].sort((a, b) => a - b) : [];
  const prevYear = year !== undefined && sorted.includes(year - 1) ? year - 1 : null;
  const nextYear = year !== undefined && sorted.includes(year + 1) ? year + 1 : null;
  const arrow =
    "shrink-0 rounded-lg border border-border px-2 py-1.5 text-sm text-muted hover:text-foreground";

  const track = (
    <div
      className="month-track relative grid grid-cols-12 flex-1 rounded-xl bg-surface border border-border p-1"
      style={{ ["--col-d" as string]: selectedMonth }}
    >
      <span
        aria-hidden="true"
        className="month-thumb pointer-events-none absolute top-1 left-1 rounded-lg bg-accent"
      />
      {MONTH_SHORT.map((label, i) => {
        const active = i === selectedMonth;
        return (
          <Link
            key={label}
            href={href(i)}
            aria-current={active ? "page" : undefined}
            className={`relative z-10 rounded-lg px-2 py-1.5 text-sm font-medium text-center transition-colors ${
              active ? "text-white" : "text-muted hover:text-foreground"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </div>
  );

  if (!prevYear && !nextYear) {
    return <div className="hidden lg:block">{track}</div>;
  }

  return (
    <div className="hidden lg:flex items-center gap-2">
      {prevYear ? (
        <Link href={href(11, prevYear)} className={arrow} aria-label={`Grudzień ${prevYear}`}>
          ‹ {prevYear}
        </Link>
      ) : null}
      {track}
      {nextYear ? (
        <Link href={href(0, nextYear)} className={arrow} aria-label={`Styczeń ${nextYear}`}>
          {nextYear} ›
        </Link>
      ) : null}
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { MONTH_NAMES } from "@/lib/categories";

// Wersja na telefon: miesiąc wygląda jak tytuł strony, a nie jak pole formularza.
// Natywny <select> leży niewidocznie na wierzchu, więc dotknięcie otwiera
// systemowy wybierak (na iOS przewijane koło) i za darmo mamy obsługę
// klawiatury oraz czytników ekranu.
export function MonthPicker({
  selectedMonth,
  year,
  basePath = "/",
  years,
}: {
  selectedMonth: number;
  year: number;
  basePath?: string;
  /** Podaj, żeby w wybieraku były też inne lata (grupowane po roku). */
  years?: number[];
}) {
  const router = useRouter();

  // Wartość koduje rok i miesiąc, bo jeden <select> obsługuje oba naraz —
  // osobny przełącznik roku byłby drugą kontrolką do tego samego.
  const multiYear = !!years && years.length > 1;
  const sorted = multiYear ? [...years].sort((a, b) => b - a) : [];

  const go = (value: string) => {
    const [y, m] = value.split("-").map(Number);
    router.push(multiYear ? `${basePath}?year=${y}&month=${m}` : `${basePath}?month=${m}`);
  };

  return (
    // Ujemne marginesy zrównoważone paddingiem: pole dotyku rośnie do ~44 px,
    // a element nadal zajmuje w układzie tyle co sam tekst.
    <div className="relative inline-flex items-center gap-1.5 self-start -m-2 p-2 rounded-lg focus-within:ring-2 focus-within:ring-accent lg:hidden">
      <span className="text-xl font-semibold text-foreground">
        {MONTH_NAMES[selectedMonth]} {year}
      </span>
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-muted"
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
      <select
        value={`${year}-${selectedMonth}`}
        aria-label="Wybierz miesiąc"
        onChange={(e) => go(e.target.value)}
        className="absolute inset-0 w-full h-full appearance-none opacity-0"
      >
        {multiYear ? (
          sorted.map((y) => (
            <optgroup key={y} label={String(y)}>
              {MONTH_NAMES.map((name, i) => (
                <option key={`${y}-${name}`} value={`${y}-${i}`}>
                  {name} {y}
                </option>
              ))}
            </optgroup>
          ))
        ) : (
          MONTH_NAMES.map((name, i) => (
            <option key={name} value={`${year}-${i}`}>
              {name} {year}
            </option>
          ))
        )}
      </select>
    </div>
  );
}

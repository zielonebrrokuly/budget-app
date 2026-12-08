import { Card } from "@/components/Card";
import { QuickEntriesManager } from "@/components/QuickEntriesManager";
import { getCategories, getFrequentEntries, getQuickEntries } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function UstawieniaSzybkiePage() {
  const [entries, expenseCategories, incomeCategories, zHistorii] = await Promise.all([
    getQuickEntries(),
    getCategories("EXPENSE"),
    getCategories("INCOME"),
    getFrequentEntries(),
  ]);

  // Nie proponujemy tego, co już jest skrótem.
  const podpowiedzi = zHistorii.filter(
    (h) =>
      !entries.some(
        (e) => e.type === h.type && e.category === h.category && e.description === h.description,
      ),
  );

  return (
    <Card className="max-w-2xl">
      <h2 className="font-medium text-foreground mb-1">Szybkie kategorie</h2>
      <p className="text-sm text-muted mb-4">
        Skróty nad formularzem dodawania transakcji. Kliknięcie podstawia kategorię, opis i
        podpowiadaną kwotę — nic nie zapisuje, więc kwotę możesz poprawić przed dodaniem.
      </p>
      <QuickEntriesManager
        entries={entries}
        podpowiedzi={podpowiedzi}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
      />
    </Card>
  );
}

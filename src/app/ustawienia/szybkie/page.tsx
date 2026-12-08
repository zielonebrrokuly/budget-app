import { Card } from "@/components/Card";
import { QuickEntriesManager } from "@/components/QuickEntriesManager";
import { getCategories, getQuickEntries } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function UstawieniaSzybkiePage() {
  const [entries, expenseCategories, incomeCategories] = await Promise.all([
    getQuickEntries(),
    getCategories("EXPENSE"),
    getCategories("INCOME"),
  ]);

  return (
    <Card className="max-w-2xl">
      <h2 className="font-medium text-foreground mb-1">Szybkie kategorie</h2>
      <p className="text-sm text-muted mb-4">
        Skróty nad formularzem dodawania transakcji. Kliknięcie podstawia kategorię, opis i
        podpowiadaną kwotę — nic nie zapisuje, więc kwotę możesz poprawić przed dodaniem.
      </p>
      <QuickEntriesManager
        entries={entries}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
      />
    </Card>
  );
}

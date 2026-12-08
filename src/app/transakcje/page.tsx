import { FoodBudgetPanel } from "@/components/FoodBudgetPanel";
import { TransactionForm } from "@/components/TransactionForm";
import { TransactionsSearch } from "@/components/TransactionsSearch";
import {
  getAvailableYears,
  getCategories,
  getFoodCard,
  getFrequentEntries,
  getQuickEntries,
  getTransactions,
} from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function TransakcjePage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; category?: string; type?: string }>;
}) {
  const params = await searchParams;
  const now = new Date();
  const year = params.year ? Number(params.year) : now.getFullYear();
  // Brak parametru = świeże wejście → bieżący miesiąc.
  // Pusty parametr (month="") = jawnie wybrany „Cały rok" → bez filtra miesiąca.
  const month =
    params.month === undefined
      ? now.getMonth()
      : params.month === ""
        ? undefined
        : Number(params.month);
  const category = params.category?.trim() || undefined;
  // Brak/pusty rodzaj = wydatki i przychody razem.
  const type =
    params.type === "EXPENSE" || params.type === "INCOME" ? params.type : undefined;

  // Panel Jedzenie dotyczy konkretnego miesiąca; przy „Cały rok" bierzemy bieżący.
  const budgetMonth = month ?? now.getMonth();

  const [years, transactions, expenseCategories, incomeCategories, foodCard, zHistorii, skroty] = await Promise.all([
    getAvailableYears(),
    getTransactions(type, year, month, category),
    getCategories("EXPENSE"),
    getCategories("INCOME"),
    getFoodCard(year, budgetMonth),
    getFrequentEntries(),
    getQuickEntries(),
  ]);

  // Filtr kategorii musi obejmować obie strony, inaczej przy „wydatki i przychody”
  // nie dałoby się wybrać kategorii przychodu.
  const filterCategories =
    type === "INCOME"
      ? incomeCategories
      : type === "EXPENSE"
        ? expenseCategories
        : [...expenseCategories, ...incomeCategories];

  const advancedActive =
    !!category ||
    !!type ||
    month === undefined ||
    month !== now.getMonth() ||
    year !== now.getFullYear();

  // Skróty zdefiniowane ręcznie mają pierwszeństwo. Dopiero gdy ich nie ma,
  // podpowiadamy to, co samo się powtarza w historii — żeby formularz był
  // użyteczny od pierwszego dnia, bez konfigurowania czegokolwiek.
  const szablony =
    skroty.length > 0
      ? skroty.map((s) => ({
          type: s.type,
          category: s.category,
          description: s.description,
          amount: s.amount,
        }))
      : zHistorii;

  const outlineBox = "bg-surface rounded-2xl p-5";

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="order-1 lg:order-none flex flex-col gap-6 lg:col-start-3 lg:row-start-2">
          <div className={outlineBox}>
            <h2 className="font-medium text-foreground mb-4">Dodaj transakcję</h2>
            <TransactionForm
              expenseCategories={expenseCategories}
              incomeCategories={incomeCategories}
              szablony={szablony}
            />
          </div>
          <div className={outlineBox}>
            <FoodBudgetPanel
              remaining={foodCard.remaining}
              spent={foodCard.spent}
              loaded={foodCard.loaded}
            />
          </div>
        </div>
        <TransactionsSearch
          basePath="/transakcje"
          years={years}
          year={year}
          month={month}
          filterCategories={filterCategories}
          category={category}
          advancedActive={advancedActive}
          activeType={type}
          transactions={transactions}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
          searchClassName="order-2 lg:order-none lg:col-span-3 lg:row-start-1"
          listClassName="order-3 lg:order-none lg:col-span-2 lg:col-start-1 lg:row-start-2"
        />
      </div>
    </div>
  );
}

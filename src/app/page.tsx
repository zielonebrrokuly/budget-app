import { Card } from "@/components/Card";
import { CategoryPieChart } from "@/components/CategoryPieChart";
import { DashboardSections } from "@/components/DashboardSections";
import { DashboardTiles } from "@/components/DashboardTiles";
import { MonthlyLimitBar } from "@/components/MonthlyLimitBar";
import { MonthPicker } from "@/components/MonthPicker";
import { MonthSwitcher } from "@/components/MonthSwitcher";
import { PlannedExpensesList } from "@/components/PlannedExpensesList";
import { RecentTransactionsList } from "@/components/RecentTransactionsList";
import { MONTH_NAMES } from "@/lib/categories";
import { categoryChartRowEquivalent } from "@/lib/categoryChart";
import type { DashboardSectionId } from "@/lib/dashboardSections";
import {
  getAvailableYears,
  getMonthlyLimit,
  getCategoryBreakdown,
  getDashboardSectionOrder,
  getMonthTotals,
  getPlannedExpenses,
  getRecentTransactions,
  getRecentTransactionsLimit,
  getRunningBalance,
  getTileVisibility,
} from "@/lib/queries";
import { TILE_KEYS, type TileKey } from "@/lib/tiles";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>;
}) {
  const params = await searchParams;
  const now = new Date();
  // Rok z adresu, nie tylko z zegara — po zmianie roku poprzednie miesiące
  // muszą pozostać osiągalne, a nie znikać z przełącznika.
  const year = params.year ? Number(params.year) : now.getFullYear();
  const selectedMonth = params.month !== undefined ? Number(params.month) : now.getMonth();

  const [totals, runningBalance, breakdown, plannedExpenses, tileVisibility, sectionOrder, recentLimit, years, monthlyLimit] =
    await Promise.all([
      getMonthTotals(year, selectedMonth),
      getRunningBalance(year, selectedMonth),
      getCategoryBreakdown(year, selectedMonth, "EXPENSE"),
      getPlannedExpenses(year, selectedMonth),
      getTileVisibility(),
      getDashboardSectionOrder(),
      getRecentTransactionsLimit(),
      getAvailableYears(),
      getMonthlyLimit(),
    ]);

  // Liczba pokazanych ostatnich transakcji nie przekracza limitu z Ustawień,
  // ale też nie jest większa niż „wysokość" karty wykresu obok — żeby obie
  // kolumny kończyły się mniej więcej na tej samej wysokości.
  const visibleRecentCount =
    breakdown.length > 0
      ? Math.min(recentLimit, categoryChartRowEquivalent(breakdown.length))
      : recentLimit;
  const recentTransactions = await getRecentTransactions(visibleRecentCount);

  const monthLabel = `${MONTH_NAMES[selectedMonth]} ${year}`;

  const tileValues: Record<TileKey, number> = {
    income: totals.income,
    expense: totals.expense,
    savingsMonth: totals.savings,
    savingsTotal: runningBalance,
  };
  const anyTileVisible = TILE_KEYS.some((k) => tileVisibility[k]);

  const sections: Partial<Record<DashboardSectionId, React.ReactNode>> = {
    tiles: anyTileVisible ? (
      <DashboardTiles visibility={tileVisibility} values={tileValues} />
    ) : undefined,

    categoryChart: (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-medium text-foreground mb-4">Ostatnie transakcje</h2>
          <RecentTransactionsList transactions={recentTransactions} />
        </Card>
        <Card>
          <h2 className="font-medium text-foreground mb-4">Wydatki</h2>
          <CategoryPieChart data={breakdown} />
        </Card>
      </div>
    ),

    toPay: (
      <Card>
        <h2 className="font-medium text-foreground mb-4">To Do</h2>
        <PlannedExpensesList expenses={plannedExpenses} year={year} month={selectedMonth} />
      </Card>
    ),
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Tytuł tylko dla czytników ekranu — na ekranie byłby zbędny, bo miesiąc
          widać w przełączniku poniżej, a nazwę sekcji w nawigacji. */}
      <h1 className="sr-only">Dashboard — {monthLabel}</h1>

      <MonthPicker selectedMonth={selectedMonth} year={year} years={years} />
      <MonthSwitcher selectedMonth={selectedMonth} year={year} years={years} />

      {/* Poza mechanizmem kolejności sekcji — pasek ma być zawsze u góry,
          bo jego sens polega na tym, że widzisz go od razu po wejściu. */}
      {monthlyLimit !== null && (
        <Card>
          <MonthlyLimitBar spent={totals.expense} limit={monthlyLimit} />
        </Card>
      )}

      <DashboardSections initialOrder={sectionOrder} sections={sections} />
    </div>
  );
}

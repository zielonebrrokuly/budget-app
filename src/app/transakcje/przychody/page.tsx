import { redirect } from "next/navigation";

// Patrz /transakcje/wydatki — stary adres przenosi na połączoną listę.
export default function PrzychodyPage() {
  redirect("/transakcje?type=INCOME");
}

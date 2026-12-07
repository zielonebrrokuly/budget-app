import { redirect } from "next/navigation";

// Wydatki i przychody są teraz na jednej liście. Stary adres zostaje i przenosi
// na nią z ustawionym filtrem, żeby zakładki w przeglądarce dalej działały.
export default function WydatkiPage() {
  redirect("/transakcje?type=EXPENSE");
}

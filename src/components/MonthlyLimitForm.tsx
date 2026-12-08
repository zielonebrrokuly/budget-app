"use client";

import { useActionState } from "react";
import { setMonthlyLimit, type ActionState } from "@/lib/actions";
import { AmountInput } from "@/components/AmountInput";

const initialState: ActionState = {};

export function MonthlyLimitForm({ limit }: { limit: number | null }) {
  const [state, formAction, pending] = useActionState(setMonthlyLimit, initialState);

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <AmountInput
        name="monthlyLimit"
        defaultValue={limit !== null ? String(limit).replace(".", ",") : ""}
        placeholder="np. 9000 — puste wyłącza"
        className="flex-1 min-w-[150px] rounded-lg bg-surface-alt border border-border px-2.5 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
      />
      <button
        type="submit"
        disabled={pending}
        className="shrink-0 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-medium px-3 py-1.5 transition-colors"
      >
        {pending ? "Zapisywanie…" : "Zapisz"}
      </button>
      {state.error && <p className="w-full text-xs text-negative">{state.error}</p>}
      {state.success && <p className="w-full text-xs text-positive">Zapisano.</p>}
    </form>
  );
}

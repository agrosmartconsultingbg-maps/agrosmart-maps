export type PlanProgress = {
  id: string;
  operation_type: string;
  product: string | null;
  planned_dka: number | string;
  done_dka: number | string;
};

function planLabel(plan: PlanProgress) {
  const planned = Math.round((Number(plan.planned_dka) || 0) * 100) / 100;
  const doneRaw = Number(plan.done_dka) || 0;
  const done = Math.round(Math.min(planned, doneRaw) * 100) / 100;
  const remain = Math.round(Math.max(0, planned - done) * 100) / 100;
  const pct = planned ? Math.round((done / planned) * 100) : 0;
  const kind = plan.operation_type.split(" · ").pop() || plan.operation_type;
  const title = plan.product ? `${kind} · ${plan.product}` : kind;
  return `${title} · ${done} / ${planned} дка · ${pct}% · остават ${remain}`;
}

export function PlanBar({ plans, scroll }: { plans: PlanProgress[]; scroll?: boolean }) {
  if (plans.length === 0) return null;
  return (
    <div className={scroll
      ? "flex h-7 items-center gap-3 overflow-x-auto border-t border-black/10 px-3 text-xs whitespace-nowrap"
      : "flex flex-wrap gap-x-4 gap-y-1 border-b border-black/10 px-4 py-2 text-xs text-black/70 sm:px-6"}>
      {plans.map((plan) => (
        <span key={plan.id} className="font-medium text-[#234237]">{planLabel(plan)}</span>
      ))}
    </div>
  );
}

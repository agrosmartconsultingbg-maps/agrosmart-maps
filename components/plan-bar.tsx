export type PlanBlock = {
  field_id: string;
  area_dka: number | string;
  done_dka: number | string;
  name?: string | null;
  local_name?: string | null;
};

export type PlanProgress = {
  id: string;
  operation_type: string;
  product: string | null;
  planned_dka: number | string;
  done_dka: number | string;
  blocks?: PlanBlock[] | null;
};

export function planTitle(plan: PlanProgress) {
  const kind = plan.operation_type.split(" · ").pop() || plan.operation_type;
  return plan.product ? `${kind} · ${plan.product}` : kind;
}

export function fieldProgress(block: { area_dka: number | string; done_dka: number | string }) {
  const planned = Math.round((Number(block.area_dka) || 0) * 100) / 100;
  const done = Math.round(Math.min(planned, Math.max(0, Number(block.done_dka) || 0)) * 100) / 100;
  const remain = Math.round(Math.max(0, planned - done) * 100) / 100;
  const donePct = planned ? Math.round((done / planned) * 100) : 0;
  const remainPct = planned ? Math.max(0, 100 - donePct) : 0;
  return { done, remain, donePct, remainPct };
}

function planParts(plan: PlanProgress) {
  const planned = Math.round((Number(plan.planned_dka) || 0) * 100) / 100;
  const doneRaw = Number(plan.done_dka) || 0;
  const done = Math.round(Math.min(planned, Math.max(0, doneRaw)) * 100) / 100;
  const remain = Math.round(Math.max(0, planned - done) * 100) / 100;
  const donePct = planned ? Math.round((done / planned) * 100) : 0;
  const remainPct = planned ? Math.max(0, 100 - donePct) : 0;
  return { title: planTitle(plan), done, remain, donePct, remainPct };
}

export function PlanBar({ plans, scroll, planId, onPlan }: { plans: PlanProgress[]; scroll?: boolean; planId?: string; onPlan?: (id: string) => void }) {
  if (plans.length === 0) return null;
  return (
    <div className={scroll
      ? "flex min-h-10 items-center gap-2 overflow-x-auto border-t border-black/10 px-2 py-1 text-sm whitespace-nowrap"
      : "flex flex-wrap gap-x-4 gap-y-1 border-b border-black/10 px-4 py-2 text-xs text-black/70 sm:px-6"}>
      {plans.map((plan) => {
        const parts = planParts(plan);
        const on = planId === plan.id;
        return (
          <button key={plan.id} className={`shrink-0 rounded px-2 py-1 text-left text-xs leading-tight ${on ? "border-2 border-[#234237] bg-[#234237]/10 font-semibold text-black" : "border border-transparent font-medium text-black/70 hover:bg-black/5"}`} type="button" onClick={() => onPlan?.(on ? "" : plan.id)}>
            <span className="block">{parts.title}</span>
            <span className="text-green-700">{parts.done} дка · {parts.donePct}%</span>
            {" · "}
            <span className="text-red-700">остават {parts.remain} дка · {parts.remainPct}%</span>
          </button>
        );
      })}
    </div>
  );
}

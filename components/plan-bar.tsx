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
  return { title: planTitle(plan), done, remain, donePct };
}

export function PlanBar({ plans, planId, onPlan }: { plans: PlanProgress[]; scroll?: boolean; planId?: string; onPlan?: (id: string) => void }) {
  if (plans.length === 0) return null;
  return (
    <div role="group" aria-label="Планове" className="flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap">
      <span className="shrink-0 text-[10px] font-semibold mx-muted">Планове:</span>
      {plans.map((plan) => {
        const parts = planParts(plan);
        const on = planId === plan.id;
        return (
          <button
            key={plan.id}
            className="mx-chip shrink-0 px-1.5 py-0.5 text-[10px] leading-tight"
            type="button"
            aria-pressed={on}
            title={`${parts.title}: ${parts.done} дка изпълнени, остават ${parts.remain} дка`}
            onClick={() => onPlan?.(on ? "" : plan.id)}
          >
            <span>{parts.title}</span>
            <span className="mx-meter w-12 shrink-0" aria-hidden>
              <span className="bg-[var(--mx-amber)]" style={{ width: `${Math.min(100, parts.donePct)}%` }} />
            </span>
            <span className="tabular-nums">{parts.donePct}%</span>
            <span className="opacity-75">остават {parts.remain} дка</span>

          </button>
        );
      })}
    </div>
  );
}

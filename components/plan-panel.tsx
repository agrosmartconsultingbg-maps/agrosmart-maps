"use client";

import { FormEvent, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fieldProgress, type PlanProgress } from "@/components/plan-bar";

const MENU = [
  { name: "Почвообработка", items: ["Оран", "Дискуване", "Култивиране", "Фрезоване", "Валиране", "Брануване", "Окопаване", "Сеитба"] },
  { name: "Торене", items: ["Предсеитбено", "Основно торене", "Корегиращо торене", "Оборска тор", "Варуване"] },
  { name: "Пръскане", items: ["Хербицид", "Фунгицид", "Инсектицид", "Листна тор", "Растежен регулатор", "Десикант", "Третиране на семена", "Друг вид"] },
  { name: "Други", items: ["Поливане", "Жътва", "Косене", "Балиране", "Друго"] },
];

type Block = { id: string; name: string; area: number };
type StockItem = { id: string; name: string; unit: string; quantity: number };

export function planBlockOptions(data: GeoJSON.FeatureCollection | null): Block[] {
  const seen = new Set<string>();
  const rows: Block[] = [];
  for (const feature of data?.features ?? []) {
    const id = String(feature.properties?.field_id ?? feature.id ?? "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    rows.push({
      id,
      name: String(feature.properties?.local_name || feature.properties?.block_name || "Блок"),
      area: Number(feature.properties?.area_dka ?? 0),
    });
  }
  return rows.sort((left, right) => left.name.localeCompare(right.name, "bg"));
}

export function PlanPanel({
  clientId,
  season,
  blocks,
  plans,
  onClose,
  onSaved,
}: {
  clientId: string;
  season: string;
  blocks: Block[];
  plans: PlanProgress[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [group, setGroup] = useState("");
  const [item, setItem] = useState("");
  const [stock, setStock] = useState<StockItem[]>([]);
  const [stockId, setStockId] = useState("");
  const [pick, setPick] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const current = MENU.find((entry) => entry.name === group);
  const chosenBlocks = chosen.map((id) => blocks.find((block) => block.id === id)).filter((block): block is Block => Boolean(block));
  const total = Math.round(chosenBlocks.reduce((sum, block) => sum + block.area, 0) * 100) / 100;

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !clientId) return;
    void supabase.rpc("list_stock", { p_client_id: clientId }).then(({ data }) => {
      setStock((data ?? []) as StockItem[]);
    });
  }, [clientId]);

  function chooseGroup(next: string) {
    const found = MENU.find((entry) => entry.name === next);
    if (!found) return;
    setGroup(found.name);
    setItem(found.items[0]);
  }

  function addBlock() {
    if (!pick || chosen.includes(pick)) return;
    setChosen((currentIds) => [...currentIds, pick]);
    setPick("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const operation = group && item ? `${group} · ${item}` : "";
    if (!operation) { setError("Избери обработка."); return; }
    setBusy(true);
    setError("");
    setDone("");
    const { error: saveError } = await supabase.rpc("create_plan", {
      p_client_id: clientId,
      p_season: season,
      p_operation_type: operation,
      p_stock_item_id: stockId || null,
      p_field_ids: chosen,
    });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setChosen([]);
    setStockId("");
    setDone("Планът е създаден.");
    onSaved();
  }

  async function remove(id: string) {
    if (!confirm("Да махна този план?")) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: saveError } = await supabase.rpc("delete_plan", { p_id: id });
    if (saveError) { setError(saveError.message); return; }
    onSaved();
  }

  async function dropBlock(planId: string, fieldId: string) {
    if (!confirm("Да махна тази нива от плана?")) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setError("");
    const { error: saveError } = await supabase.rpc("remove_plan_block", { p_plan_id: planId, p_field_id: fieldId });
    if (saveError) { setError(saveError.message); return; }
    onSaved();
  }

  function blockName(fieldId: string, storedName?: string | null, localName?: string | null) {
    const known = blocks.find((block) => block.id === fieldId);
    if (known) return known.name;
    const written = (localName || storedName || "").trim();
    return written || "Нива";
  }

  return (
    <div className="fixed inset-0 z-[720] overflow-auto bg-[#f4f0e8]">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-[#234237] px-3 py-3 text-white" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}>
        <button className="text-sm" type="button" onClick={onClose}>Затвори</button>
        <h2 className="text-base">Планове</h2>
        <span className="w-14" />
      </div>
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
        <form className="space-y-2 rounded-lg border border-black/10 bg-white/80 p-3" onSubmit={save}>
          <h3 className="text-sm">Нов план {season ? `· ${season}` : ""}</h3>
          <select className="w-full rounded border border-black/10 px-2 py-2 text-sm" value={group} onChange={(event) => chooseGroup(event.target.value)}>
            <option value="">Избери обработка</option>
            {MENU.map((entry, index) => <option key={entry.name} value={entry.name}>{index + 1}. {entry.name}</option>)}
          </select>
          {current ? (
            <select className="w-full rounded border border-black/10 px-2 py-2 text-sm" value={item} onChange={(event) => setItem(event.target.value)}>
              {current.items.map((name) => <option key={name}>{name}</option>)}
            </select>
          ) : null}
          <select className="w-full rounded border border-black/10 px-2 py-2 text-sm" value={stockId} onChange={(event) => setStockId(event.target.value)}>
            <option value="">От склада</option>
            {stock.filter((row) => row.quantity > 0).map((row) => (
              <option key={row.id} value={row.id}>{row.name} · {row.quantity} {row.unit}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <select className="min-w-0 flex-1 rounded border border-black/10 px-2 py-2 text-sm" value={pick} onChange={(event) => setPick(event.target.value)}>
              <option value="">Добави блок</option>
              {blocks.filter((block) => !chosen.includes(block.id)).map((block) => (
                <option key={block.id} value={block.id}>{block.name} · {block.area} дка</option>
              ))}
            </select>
            <button className="rounded border border-black/10 px-3 py-2 text-sm" type="button" onClick={addBlock} disabled={!pick}>Добави</button>
          </div>
          {chosenBlocks.length > 0 ? (
            <ul className="divide-y divide-black/5 text-sm">
              {chosenBlocks.map((block) => (
                <li key={block.id} className="flex items-center justify-between py-2">
                  <span>{block.name} · {block.area} дка</span>
                  <button className="text-xs text-red-700" type="button" onClick={() => setChosen((ids) => ids.filter((id) => id !== block.id))}>Махни</button>
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-black/50">Още няма добавени блокове.</p>}
          <p className="text-sm">Общо за плана: {total} дка</p>
          <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" disabled={busy}>{busy ? "Записвам..." : "Запази плана"}</button>
        </form>
        <section className="rounded-lg border border-black/10 bg-white/80 p-3">
          <h3 className="text-sm">Създадени</h3>
          {plans.length === 0 ? <p className="mt-2 text-sm text-black/50">Още няма план за тази година.</p> : null}
          <ul className="mt-2 divide-y divide-black/5">
            {plans.map((plan) => {
              const kind = plan.operation_type.split(" · ").pop() || plan.operation_type;
              const title = plan.product ? `${kind} · ${plan.product}` : plan.operation_type;
              const rows = plan.blocks ?? [];
              return (
                <li key={plan.id} className="py-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium">{title} · {plan.planned_dka} дка</span>
                    <button className="shrink-0 px-2 py-1 text-xs text-red-700" type="button" onClick={() => void remove(plan.id)}>Махни плана</button>
                  </div>
                  {rows.length === 0 ? <p className="mt-1 text-xs text-black/50">Няма добавени ниви.</p> : (
                    <ul className="mt-1 divide-y divide-black/5">
                      {rows.map((block) => {
                        const step = fieldProgress(block);
                        const area = Number(block.area_dka) || 0;
                        return (
                          <li key={block.field_id} className="flex items-center justify-between gap-2 py-1.5">
                            <span className="min-w-0">
                              <span className="block truncate">{blockName(block.field_id, block.name, block.local_name)} · {area} дка</span>
                              <span className="block text-xs">
                                <span className="text-green-700">{step.done} дка · {step.donePct}%</span>
                                {" · "}
                                <span className="text-red-700">остават {step.remain} дка · {step.remainPct}%</span>
                              </span>
                            </span>
                            <button className="shrink-0 px-2 py-1 text-xs text-red-700" type="button" onClick={() => void dropBlock(plan.id, block.field_id)}>Махни</button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

"use client";

import { FormEvent, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Item = { id: string; name: string; kind: string; unit: string; quantity: number; lot: string | null; expires_on: string | null };
type Move = {
  id: string;
  created_at: string;
  direction: string;
  quantity: number;
  unit: string;
  item_name: string;
  unit_price: number | null;
  invoice: string | null;
  field_name: string | null;
  who: string | null;
  note: string | null;
};

function bgDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("bg-BG");
}

export function WarehousePanel({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [moves, setMoves] = useState<Move[]>([]);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !clientId) return;
    const [stock, history] = await Promise.all([
      supabase.rpc("list_stock", { p_client_id: clientId }),
      supabase.rpc("list_stock_moves", { p_client_id: clientId }),
    ]);
    if (stock.error) setError(stock.error.message);
    else {
      setError("");
      setItems((stock.data ?? []) as Item[]);
    }
    if (!history.error) setMoves((history.data ?? []) as Move[]);
  }

  useEffect(() => { void load(); }, [clientId]);

  async function receive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const values = new FormData(form);
    setBusy(true);
    setError("");
    setDone("");
    const price = String(values.get("price") ?? "").trim();
    const { error: saveError } = await supabase.rpc("receive_stock", {
      p_client_id: clientId,
      p_name: String(values.get("name") ?? ""),
      p_kind: String(values.get("kind") ?? "Препарат"),
      p_unit: String(values.get("unit") ?? "л"),
      p_quantity: Number(values.get("quantity") ?? 0),
      p_lot: String(values.get("lot") ?? ""),
      p_expires: String(values.get("expires") ?? "") || null,
      p_price: price ? Number(price) : null,
      p_invoice: String(values.get("invoice") ?? ""),
    });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    form.reset();
    setDone("Заприходено.");
    await load();
  }

  return (
    <div className="fixed inset-0 z-[720] overflow-auto bg-[#f4f0e8]">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-[#234237] px-3 py-3 text-white" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}>
        <button className="text-sm" type="button" onClick={onClose}>Затвори</button>
        <h2 className="text-base">Склад</h2>
        <span className="w-14" />
      </div>
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
        <form className="grid gap-2 rounded-lg border border-black/10 bg-white/80 p-3 sm:grid-cols-2" onSubmit={receive}>
          <h3 className="sm:col-span-2 text-sm">Заприхождане</h3>
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="name" placeholder="Име, напр. Раундъп" required />
          <select className="rounded border border-black/10 px-2 py-2 text-sm" name="kind" defaultValue="Препарат">
            <option>Препарат</option>
            <option>Тор</option>
            <option>Семе</option>
          </select>
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="quantity" type="number" min="0.001" step="0.001" placeholder="Количество" required />
          <select className="rounded border border-black/10 px-2 py-2 text-sm" name="unit" defaultValue="л">
            <option value="л">л</option>
            <option value="кг">кг</option>
            <option value="бр">бр</option>
          </select>
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="price" type="number" min="0" step="0.01" placeholder="Цена за единица, по желание" />
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="invoice" placeholder="Фактура №" />
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="lot" placeholder="Партида" />
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="expires" type="date" />
          <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white sm:col-span-2" disabled={busy}>{busy ? "Записвам..." : "Заприходи"}</button>
        </form>
        <section className="rounded-lg border border-black/10 bg-white/80 p-3">
          <h3 className="text-sm">Налично</h3>
          {items.length === 0 ? <p className="mt-2 text-sm text-black/50">Складът е празен. Първо заприходи покупката.</p> : null}
          <ul className="mt-2 divide-y divide-black/5">
            {items.map((item) => (
              <li key={item.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                <div>
                  <div className="font-medium">{item.name}</div>
                  <div className="text-xs text-black/50">{[item.kind, item.lot, item.expires_on ? `до ${bgDate(item.expires_on)}` : ""].filter(Boolean).join(" · ")}</div>
                </div>
                <div className="whitespace-nowrap">{item.quantity} {item.unit}</div>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-lg border border-black/10 bg-white/80 p-3">
          <h3 className="text-sm">Движения</h3>
          {moves.length === 0 ? <p className="mt-2 text-sm text-black/50">Още няма.</p> : null}
          <ul className="mt-2 divide-y divide-black/5">
            {moves.map((move) => (
              <li key={move.id} className="py-2 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="font-medium">{move.direction === "in" ? "Вход" : "Изход"} · {move.item_name}</div>
                  <div className="whitespace-nowrap">{move.direction === "in" ? "+" : "−"}{move.quantity} {move.unit}</div>
                </div>
                <div className="text-xs text-black/50">
                  {[bgDate(move.created_at), move.who, move.field_name, move.invoice ? `фактура ${move.invoice}` : "", move.unit_price != null ? `${move.unit_price} / ${move.unit}` : ""].filter(Boolean).join(" · ")}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

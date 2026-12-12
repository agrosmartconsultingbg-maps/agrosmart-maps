"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Item = {
  id: string;
  name: string;
  kind: string;
  unit: string;
  quantity: number;
  lot: string | null;
  expires_on: string | null;
  unit_price: number | null;
  invoice: string | null;
};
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

function cell(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

function bgDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("bg-BG");
}

const STOCK_BOXES = [
  { kind: "Препарат", title: "Препарати" },
  { kind: "Тор", title: "Торове" },
  { kind: "Семе", title: "Семена" },
] as const;

function StockBox({
  title,
  rows,
  onEdit,
  onDelete,
}: {
  title: string;
  rows: Item[];
  onEdit: (item: Item) => void;
  onDelete: (item: Item) => void;
}) {
  return (
    <section className="rounded-lg border border-black/10 bg-white/80">
      <h3 className="border-b border-black/10 px-3 py-2 text-sm font-medium">{title}</h3>
      {rows.length === 0 ? <p className="px-3 py-3 text-sm text-black/40">Няма заприходени.</p> : null}
      <ul className="divide-y divide-black/5 lg:hidden">
        {rows.map((item) => (
          <li key={item.id} className="px-3 py-3">
            <div className="font-medium">{item.name}</div>
            <div className="text-sm">{item.quantity} {item.unit}</div>
            <div className="text-xs text-black/50">
              {[
                item.unit_price == null ? "" : `цена ${item.unit_price}`,
                item.invoice ? `фактура ${item.invoice}` : "",
                item.lot ? `партида ${item.lot}` : "",
                item.expires_on ? `срок ${bgDate(item.expires_on)}` : "",
              ].filter(Boolean).join(" · ") || "Без партида и срок"}
            </div>
            <div className="mt-2 flex gap-2">
              <button className="px-3 py-2 text-sm" type="button" onClick={() => onEdit(item)}>Промени</button>
              <button className="px-3 py-2 text-sm text-red-700" type="button" onClick={() => onDelete(item)}>Изтрий</button>
            </div>
          </li>
        ))}
      </ul>
      <div className={`${rows.length === 0 ? "hidden" : "hidden lg:block"} overflow-x-auto`}>
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="sticky top-0 z-10 bg-[#f4f0e8] text-xs text-black/50">
            <tr>
              <th className="px-3 py-2 font-medium">Име</th>
              <th className="px-3 py-2 font-medium">Количество</th>
              <th className="px-3 py-2 font-medium">Мярка</th>
              <th className="px-3 py-2 font-medium">Цена</th>
              <th className="px-3 py-2 font-medium">Фактура</th>
              <th className="px-3 py-2 font-medium">Партида</th>
              <th className="px-3 py-2 font-medium">Срок</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <tr key={item.id} className="border-t border-black/5">
                <td className="px-3 py-2 font-medium">{item.name}</td>
                <td className="px-3 py-2 whitespace-nowrap">{cell(item.quantity)}</td>
                <td className="px-3 py-2">{cell(item.unit)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{item.unit_price == null ? "—" : cell(item.unit_price)}</td>
                <td className="px-3 py-2">{cell(item.invoice)}</td>
                <td className="px-3 py-2">{cell(item.lot)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{item.expires_on ? bgDate(item.expires_on) : "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <button className="mr-1 px-2 py-1 text-xs" type="button" onClick={() => onEdit(item)}>Промени</button>
                  <button className="px-2 py-1 text-xs text-red-700" type="button" onClick={() => onDelete(item)}>Изтрий</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function StockPick({
  stock,
  value,
  onChange,
  compact,
}: {
  stock: { id: string; name: string; unit: string; quantity: number; kind?: string }[];
  value: string;
  onChange: (id: string) => void;
  compact?: boolean;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const matches = stock.filter((row) => row.quantity > 0 && (!needle || `${row.name} ${row.kind ?? ""}`.toLowerCase().includes(needle)));
  const rows = stock.filter((row) => row.quantity > 0 && (row.id === value || !needle || `${row.name} ${row.kind ?? ""}`.toLowerCase().includes(needle)));
  return (
    <div className="min-w-0 space-y-1">
      {compact ? null : (
        <input className="w-full rounded border border-black/10 px-2 py-2 text-sm" placeholder="Търси в склада" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
      )}
      <select className="w-full rounded border border-black/10 px-2 py-2 text-sm" name="stock" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">От склада</option>
        {rows.map((row) => (
          <option key={row.id} value={row.id}>{row.name} · {row.quantity} {row.unit}</option>
        ))}
      </select>
      {needle && matches.length === 0 ? <p className="text-xs text-black/50">Няма такъв в склада.</p> : null}
    </div>
  );
}

export function WarehousePanel({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [moves, setMoves] = useState<Move[]>([]);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [find, setFind] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const needle = find.trim().toLowerCase();
  const visible = items.filter((item) => !needle || [item.name, item.lot, item.invoice, item.kind].join(" ").toLowerCase().includes(needle));

  useEffect(() => {
    if (editing) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [editing]);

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

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const form = event.currentTarget;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const values = new FormData(form);
    const price = String(values.get("price") ?? "").trim();
    setBusy(true);
    setError("");
    setDone("");
    const { error: saveError } = await supabase.rpc("update_stock", {
      p_id: editing.id,
      p_name: String(values.get("name") ?? ""),
      p_kind: String(values.get("kind") ?? editing.kind),
      p_unit: String(values.get("unit") ?? editing.unit),
      p_quantity: Number(values.get("quantity") ?? 0),
      p_lot: String(values.get("lot") ?? ""),
      p_expires: String(values.get("expires") ?? "") || null,
      p_price: price ? Number(price) : null,
      p_invoice: String(values.get("invoice") ?? ""),
    });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setEditing(null);
    setDone("Наличността е променена.");
    await load();
  }

  async function removeItem(item: Item) {
    if (!confirm(`Да изтрия ${item.name} от склада?`)) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setError("");
    setDone("");
    const { error: saveError } = await supabase.rpc("delete_stock", { p_id: item.id });
    if (saveError) { setError(saveError.message); return; }
    if (editing?.id === item.id) setEditing(null);
    setDone("Изтрито от склада.");
    await load();
  }

  return (
    <div className="fixed inset-0 z-[720] overflow-auto bg-[#f4f0e8]">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-[#234237] px-3 py-3 text-white" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}>
        <button className="text-sm" type="button" onClick={onClose}>Затвори</button>
        <h2 className="text-base">Склад</h2>
        <span className="w-14" />
      </div>
      <div className="mx-auto max-w-5xl space-y-4 p-4">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
        <form key={editing?.id ?? "new"} ref={formRef} className="grid gap-2 rounded-lg border border-black/10 bg-white/80 p-3 sm:grid-cols-2" onSubmit={editing ? saveEdit : receive}>
          <h3 className="sm:col-span-2 text-sm">{editing ? `Промяна · ${editing.name}` : "Заприхождане"}</h3>
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="name" placeholder="Име, напр. Раундъп" defaultValue={editing?.name ?? ""} required />
          <select className="rounded border border-black/10 px-2 py-2 text-sm" name="kind" defaultValue={editing?.kind ?? "Препарат"}>
            <option>Препарат</option>
            <option>Тор</option>
            <option>Семе</option>
          </select>
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="quantity" type="number" min="0" step="0.001" placeholder="Количество" defaultValue={editing ? String(editing.quantity) : ""} required />
          <select className="rounded border border-black/10 px-2 py-2 text-sm" name="unit" defaultValue={editing?.unit ?? "л"}>
            <option value="л">л</option>
            <option value="кг">кг</option>
            <option value="бр">бр</option>
          </select>
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="price" type="number" min="0" step="0.01" placeholder="Цена за единица, по желание" defaultValue={editing?.unit_price ?? ""} />
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="invoice" placeholder="Фактура №" defaultValue={editing?.invoice ?? ""} />
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="lot" placeholder="Партида" defaultValue={editing?.lot ?? ""} />
          <input className="rounded border border-black/10 px-2 py-2 text-sm" name="expires" type="date" defaultValue={editing?.expires_on ? editing.expires_on.slice(0, 10) : ""} />
          <div className="flex gap-2 sm:col-span-2">
            <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" disabled={busy}>{busy ? "Записвам..." : editing ? "Запази" : "Заприходи"}</button>
            {editing ? <button className="px-3 py-2 text-sm" type="button" onClick={() => setEditing(null)}>Откажи</button> : null}
          </div>
        </form>
        <input className="w-full rounded border border-black/10 bg-white/80 px-3 py-2 text-sm" placeholder="Търси в склада" value={find} onChange={(event) => setFind(event.target.value)} />
        {STOCK_BOXES.map((box) => (
          <StockBox
            key={box.kind}
            title={box.title}
            rows={visible.filter((item) => item.kind === box.kind)}
            onEdit={setEditing}
            onDelete={(item) => void removeItem(item)}
          />
        ))}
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

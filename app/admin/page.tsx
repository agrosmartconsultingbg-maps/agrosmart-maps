"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSignupClient, getSupabaseBrowserClient } from "@/lib/supabase/client";

type ClientRow = { id: string; name: string; village: string | null };
type AccountRow = { client_id: string; user_id: string; email: string | null; label: string | null };

export default function AdminPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [clientName, setClientName] = useState("");
  const [village, setVillage] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [label, setLabel] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function load() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const [clientsRes, accountsRes] = await Promise.all([
      supabase.rpc("my_clients"),
      supabase.rpc("client_accounts"),
    ]);
    if (clientsRes.error) setError(clientsRes.error.message);
    const rows = (clientsRes.data ?? []) as ClientRow[];
    setClients(rows);
    setSelectedId((current) => current || rows[0]?.id || "");
    setAccounts((accountsRes.data ?? []) as AccountRow[]);
  }

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/"); return; }
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) { router.replace("/"); return; }
      const { data: role } = await supabase.rpc("my_role");
      if (role !== "admin") { router.replace("/map"); return; }
      setReady(true);
      void load();
    });
  }, [router]);

  async function createClient(event: FormEvent) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true); setError(""); setDone("");
    const { data, error: createError } = await supabase.rpc("create_client", { p_name: clientName, p_village: village });
    setBusy(false);
    if (createError) { setError(createError.message); return; }
    setDone(`Клиент ${clientName} е създаден. Сега му добави профил.`);
    setClientName(""); setVillage(""); setSelectedId(String(data));
    await load();
  }

  async function addAccount(event: FormEvent) {
    event.preventDefault();
    const signup = getSignupClient();
    const admin = getSupabaseBrowserClient();
    if (!signup || !admin || !selectedId) return;
    setBusy(true); setError(""); setDone("");
    const { data, error: signError } = await signup.auth.signUp({ email, password });
    if (signError || !data.user) { setBusy(false); setError(signError?.message ?? "Не успях да създам профила."); return; }
    const { error: linkError } = await admin.rpc("add_client_account", { p_client_id: selectedId, p_user_id: data.user.id, p_email: email, p_label: label });
    setBusy(false);
    if (linkError) { setError(linkError.message); return; }
    const client = clients.find((item) => item.id === selectedId);
    setDone(`Профилът е вързан към ${client?.name ?? "клиента"}. Вход: ${email}`);
    setLabel(""); setEmail(""); setPassword("");
    await load();
  }

  if (!ready) return <main className="p-6 text-sm">Проверявам достъпа...</main>;

  return (
    <main className="min-h-screen">
      <header className="flex items-center justify-between border-b border-black/10 px-6 py-4">
        <div><p className="text-xs tracking-[0.2em] uppercase text-[#234237]">Админ</p><h1 className="mt-1 text-2xl">Клиенти и профили</h1></div>
        <a className="text-sm underline" href="/map">Към картата</a>
      </header>
      <section className="grid gap-6 p-6 lg:grid-cols-2">
        <form className="space-y-3 rounded-lg border border-black/10 bg-white/70 p-4" onSubmit={createClient}>
          <h2 className="text-lg">1. Нов клиент</h2>
          <p className="text-sm text-black/60">Стопанството. Нивите са негови.</p>
          <input className="w-full rounded border border-black/10 px-3 py-2" placeholder="Име, напр. Гълъбинци" value={clientName} onChange={(e) => setClientName(e.target.value)} required />
          <input className="w-full rounded border border-black/10 px-3 py-2" placeholder="Село" value={village} onChange={(e) => setVillage(e.target.value)} />
          <button className="rounded bg-[#234237] px-4 py-2 text-sm text-white" disabled={busy}>Създай клиент</button>
        </form>
        <form className="space-y-3 rounded-lg border border-black/10 bg-white/70 p-4" onSubmit={addAccount}>
          <h2 className="text-lg">2. Профил към клиент</h2>
          <p className="text-sm text-black/60">Човекът, който влиза. Може да са 2–3 към един клиент.</p>
          <select className="w-full rounded border border-black/10 bg-white px-3 py-2" value={selectedId} onChange={(e) => setSelectedId(e.target.value)} required>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
          </select>
          <input className="w-full rounded border border-black/10 px-3 py-2" placeholder="Кой е, напр. синът" value={label} onChange={(e) => setLabel(e.target.value)} />
          <input className="w-full rounded border border-black/10 px-3 py-2" type="email" placeholder="Имейл за вход" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input className="w-full rounded border border-black/10 px-3 py-2" type="text" placeholder="Парола" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
          <button className="rounded bg-[#234237] px-4 py-2 text-sm text-white" disabled={busy || !selectedId}>Добави профил</button>
        </form>
      </section>
      {error ? <p className="px-6 text-sm text-red-700">{error}</p> : null}
      {done ? <p className="px-6 text-sm text-[#234237]">{done}</p> : null}
      <section className="p-6">
        <div className="rounded-lg border border-black/10 bg-white/70">
          <h2 className="border-b border-black/10 px-4 py-3 text-lg">Какво има</h2>
          <ul>
            {clients.map((client) => {
              const people = accounts.filter((account) => account.client_id === client.id);
              return (
                <li key={client.id} className="border-b border-black/5 px-4 py-3 text-sm">
                  <span className="font-medium">{client.name}</span>
                  {client.village ? <span className="text-black/60"> · {client.village}</span> : null}
                  <div className="mt-1 text-black/70">{people.length > 0 ? people.map((person) => person.label || person.email).join(", ") : "Няма профил още"}</div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </main>
  );
}

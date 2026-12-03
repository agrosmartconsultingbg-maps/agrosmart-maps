"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSignupClient, getSupabaseBrowserClient } from "@/lib/supabase/client";

type ClientRow = { id: string; name: string; village: string | null };

export default function AdminPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [name, setName] = useState("");
  const [village, setVillage] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function loadClients() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data, error: loadError } = await supabase.rpc("my_clients");
    if (loadError) {
      setError(loadError.message);
      return;
    }
    setClients((data ?? []) as ClientRow[]);
  }

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      router.replace("/");
      return;
    }
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) {
        router.replace("/");
        return;
      }
      const { data: role } = await supabase.rpc("my_role");
      if (role !== "admin") {
        router.replace("/map");
        return;
      }
      setReady(true);
      void loadClients();
    });
  }, [router]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const signup = getSignupClient();
    const admin = getSupabaseBrowserClient();
    if (!signup || !admin) return;
    setBusy(true);
    setError("");
    setDone("");

    const { data, error: signError } = await signup.auth.signUp({ email, password });
    if (signError || !data.user) {
      setBusy(false);
      setError(signError?.message ?? "Не успях да създам акаунта.");
      return;
    }

    const { error: linkError } = await admin.rpc("create_client_profile", {
      p_user_id: data.user.id,
      p_name: name,
      p_village: village,
      p_email: email,
    });
    setBusy(false);
    if (linkError) {
      setError(linkError.message);
      return;
    }

    setDone(`Готово. ${name} влиза с ${email} и паролата, която сложи.`);
    setName("");
    setVillage("");
    setEmail("");
    setPassword("");
    await loadClients();
  }

  if (!ready) return <main className="p-6 text-sm">Проверявам достъпа...</main>;

  return (
    <main className="min-h-screen">
      <header className="flex items-center justify-between border-b border-black/10 px-6 py-4">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-[#234237]">Админ</p>
          <h1 className="mt-1 text-2xl">Клиенти</h1>
        </div>
        <a className="text-sm underline" href="/map">
          Към картата
        </a>
      </header>
      <section className="grid gap-6 p-6 lg:grid-cols-2">
        <form className="space-y-3 rounded-lg border border-black/10 bg-white/70 p-4" onSubmit={onSubmit}>
          <h2 className="text-lg">Нов клиент</h2>
          <input className="w-full rounded border border-black/10 px-3 py-2" placeholder="Име" value={name} onChange={(e) => setName(e.target.value)} required />
          <input className="w-full rounded border border-black/10 px-3 py-2" placeholder="Село" value={village} onChange={(e) => setVillage(e.target.value)} />
          <input className="w-full rounded border border-black/10 px-3 py-2" type="email" placeholder="Имейл за вход" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input className="w-full rounded border border-black/10 px-3 py-2" type="text" placeholder="Парола" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
          <button className="rounded bg-[#234237] px-4 py-2 text-sm text-white disabled:opacity-60" type="submit" disabled={busy}>
            {busy ? "Създавам..." : "Създай профил"}
          </button>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
        </form>
        <div className="rounded-lg border border-black/10 bg-white/70">
          <h2 className="border-b border-black/10 px-4 py-3 text-lg">Създадени</h2>
          <ul>
            {clients.map((client) => (
              <li key={client.id} className="border-b border-black/5 px-4 py-3 text-sm">
                <span className="font-medium">{client.name}</span>
                {client.village ? <span className="text-black/60"> · {client.village}</span> : null}
              </li>
            ))}
            {clients.length === 0 ? <li className="px-4 py-3 text-sm">Няма клиенти.</li> : null}
          </ul>
        </div>
      </section>
    </main>
  );
}

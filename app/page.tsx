"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("agrosmartconsultingbg@gmail.com");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace("/map");
    });
  }, [router]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    setError("");
    const { error: signError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    setBusy(false);
    if (signError) {
      setError("Грешен имейл или парола.");
      return;
    }
    router.replace("/map");
  }

  return (
    <main className="grid min-h-screen place-items-center px-6">
      <form
        className="w-full max-w-sm space-y-4 rounded-lg border border-black/10 bg-white/80 p-6"
        onSubmit={onSubmit}
      >
        <p className="text-xs tracking-[0.2em] uppercase text-[#234237]">
          Агро Смарт Консултинг
        </p>
        <h1 className="text-2xl">Вход</h1>
        <label className="block text-sm">
          Имейл
          <input
            className="mt-1 w-full rounded border border-black/10 px-3 py-2"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label className="block text-sm">
          Парола
          <input
            className="mt-1 w-full rounded border border-black/10 px-3 py-2"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <button
          className="w-full rounded bg-[#234237] px-4 py-2 text-sm text-white disabled:opacity-60"
          type="submit"
          disabled={busy}
        >
          {busy ? "Влизам..." : "Вход"}
        </button>
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
      </form>
    </main>
  );
}

"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useMapTheme } from "@/lib/map-theme";
import { ThemeSwitch } from "@/components/map-theme-switch";

export default function LoginPage() {
  const router = useRouter();
  const [theme, setTheme] = useMapTheme();
  const [mounted, setMounted] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMounted(true);
    void getSupabaseBrowserClient()?.auth.getSession().then(({ data }) => {
      if (data.session) router.replace("/map");
    });
  }, [router]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    setError("");
    const { error: signError } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (signError) {
      setError("Грешен имейл или парола.");
      return;
    }
    router.replace("/map");
  }

  return (
    <main data-theme={mounted ? theme : undefined} className="map-app grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm space-y-4">
        <div className="flex justify-end">
          <ThemeSwitch theme={theme} onChange={setTheme} compact />
        </div>
        <form className="mx-card space-y-5 p-6 shadow-[var(--mx-shadow)]" onSubmit={onSubmit}>
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--mx-accent)]">Агро Смарт Консултинг</p>
            <h1 className="text-2xl font-semibold tracking-tight">Вход</h1>
          </div>
          <label className="mx-label">
            Имейл
            <input className="mx-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="mx-label">
            Парола
            <input className="mx-input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <button className="mx-btn mx-btn-primary w-full" disabled={busy}>{busy ? "Влизам..." : "Вход"}</button>
          {error ? <p role="alert" className="mx-note mx-note-danger">{error}</p> : null}
        </form>
      </div>
    </main>
  );
}

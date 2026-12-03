"use client";

import { FormEvent, useState } from "react";
import { getSignupClient, getSupabaseBrowserClient } from "@/lib/supabase/client";

export function NewClientForm({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [village, setVillage] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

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

    setDone(`Готово. ${name} влиза с ${email}.`);
    setName("");
    setVillage("");
    setEmail("");
    setPassword("");
    onCreated();
  }

  if (!open) {
    return (
      <button className="text-sm underline" onClick={() => setOpen(true)}>
        Нов клиент
      </button>
    );
  }

  return (
    <form className="space-y-2 rounded-lg border border-black/10 bg-white/70 p-3" onSubmit={onSubmit}>
      <p className="text-sm">Нов клиент</p>
      <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" placeholder="Име" value={name} onChange={(e) => setName(e.target.value)} required />
      <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" placeholder="Село" value={village} onChange={(e) => setVillage(e.target.value)} />
      <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" type="email" placeholder="Имейл" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" type="text" placeholder="Парола" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
      <div className="flex gap-3">
        <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white disabled:opacity-60" type="submit" disabled={busy}>
          {busy ? "Създавам..." : "Създай"}
        </button>
        <button className="text-sm underline" type="button" onClick={() => setOpen(false)}>
          Отказ
        </button>
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
    </form>
  );
}

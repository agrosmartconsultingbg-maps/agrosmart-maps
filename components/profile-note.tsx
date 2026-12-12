"use client";

import { FormEvent, useState } from "react";
import useSWR from "swr";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const MAX_NOTE_LENGTH = 500;

async function fetchNote(userId: string) {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error("Няма връзка с базата.");
  const { data, error } = await supabase
    .from("profile_notes")
    .select("note")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.note as string | undefined) ?? "";
}

export function ProfileNote({ userId }: { userId: string }) {
  const { data, error, isLoading } = useSWR(["profile-note", userId], () => fetchNote(userId));
  if (error) return <p role="alert" className="text-xs text-[var(--mx-danger)]">{error.message}</p>;
  if (isLoading || data === undefined) return <p className="text-xs mx-muted">Зареждам бележката...</p>;
  return <NoteForm key={data} userId={userId} initialNote={data} />;
}

function NoteForm({ userId, initialNote }: { userId: string; initialNote: string }) {
  const [note, setNote] = useState(initialNote);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    setError("");
    setMessage("");
    const { error: saveError } = await supabase
      .from("profile_notes")
      .upsert({ user_id: userId, note: note.trim(), updated_at: new Date().toISOString() });
    setBusy(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    setMessage("Записано.");
  }

  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={save}>
      <label className="min-w-0 flex-1 text-xs mx-muted">
        Бележка за профила
        <input
          className="mx-input mt-1 w-full"
          type="text"
          maxLength={MAX_NOTE_LENGTH}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Букви и цифри"
        />
      </label>
      <button className="mx-btn" disabled={busy}>{busy ? "Записвам..." : "Запази"}</button>
      {message ? <p role="status" className="w-full text-xs">{message}</p> : null}
      {error ? <p role="alert" className="w-full text-xs text-[var(--mx-danger)]">{error}</p> : null}
    </form>
  );
}

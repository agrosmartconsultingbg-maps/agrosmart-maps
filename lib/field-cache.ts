import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { online, readBlob, saveBlob, saveCache } from "@/lib/offline";

type Signed = { path?: string | null; signedUrl?: string | null };
type History = {
  visits?: { photos?: string[] | null }[];
  soils?: { pdf_path?: string | null }[];
};

export function historyKey(fieldId: string, season: string) {
  return `history:${fieldId}:${season || ""}`;
}

export async function keepSigned(bucket: string, signed: Signed[]) {
  for (const item of signed) {
    if (!item.path || !item.signedUrl) continue;
    const key = `${bucket}:${item.path}`;
    if (await readBlob(key)) continue;
    try {
      const response = await fetch(item.signedUrl);
      if (!response.ok) continue;
      const blob = await response.blob();
      if (blob.size > 8_000_000) continue;
      await saveBlob(key, blob);
    } catch { /* една снимка не спира останалите */ }
  }
}

export async function urlsFor(bucket: string, paths: string[], fresh: Record<string, string>) {
  const next = { ...fresh };
  for (const path of paths) {
    if (next[path]) continue;
    const blob = await readBlob(`${bucket}:${path}`);
    if (blob) next[path] = URL.createObjectURL(blob);
  }
  return next;
}

export async function warmHistories(ids: string[], season: string) {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || !online() || ids.length === 0) return;
  for (const id of ids) {
    const { data, error } = await supabase.rpc("field_history", { p_field_id: id, p_season: season || null });
    if (error || !data) continue;
    saveCache(historyKey(id, season), data);
    const history = data as History;
    const photos = (history.visits ?? []).flatMap((visit) => visit.photos ?? []);
    if (photos.length > 0) {
      const signed = await supabase.storage.from("visit-photos").createSignedUrls(photos, 3600);
      await keepSigned("visit-photos", signed.data ?? []);
    }
    const pdfs = (history.soils ?? []).map((item) => item.pdf_path).filter(Boolean) as string[];
    if (pdfs.length > 0) {
      const signed = await supabase.storage.from("soil-docs").createSignedUrls(pdfs, 3600);
      await keepSigned("soil-docs", signed.data ?? []);
    }
  }
}

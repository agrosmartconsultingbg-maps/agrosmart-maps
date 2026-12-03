const CACHE = "agrosmart-cache";
const QUEUE = "agrosmart-queue";

export type OfflineJob = { id: string; fn: string; args: Record<string, unknown> };

export function saveCache(key: string, value: unknown) {
  try { localStorage.setItem(`${CACHE}:${key}`, JSON.stringify(value)); } catch { /* full storage */ }
}

export function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`${CACHE}:${key}`);
    return raw ? JSON.parse(raw) as T : null;
  } catch {
    return null;
  }
}

export function queueJob(job: Omit<OfflineJob, "id">) {
  const jobs = readQueue();
  jobs.push({ ...job, id: crypto.randomUUID() });
  localStorage.setItem(QUEUE, JSON.stringify(jobs));
}

export function readQueue(): OfflineJob[] {
  try { return JSON.parse(localStorage.getItem(QUEUE) || "[]") as OfflineJob[]; } catch { return []; }
}

export function writeQueue(jobs: OfflineJob[]) {
  localStorage.setItem(QUEUE, JSON.stringify(jobs));
}

export function online() {
  return typeof navigator === "undefined" || navigator.onLine;
}

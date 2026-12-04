const CACHE = "agrosmart-cache";
const QUEUE = "agrosmart-queue";

export type OfflineFile = { bucket: string; blobKey: string; path: string };
export type OfflineJob = { id: string; fn: string; args: Record<string, unknown>; files?: OfflineFile[]; localId?: string };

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

export function updateQueued(localId: string, args: Record<string, unknown>, extraFiles?: OfflineFile[]) {
  writeQueue(readQueue().map((job) => job.localId === localId ? { ...job, args, files: extraFiles?.length ? [...(job.files ?? []), ...extraFiles] : job.files } : job));
}

export function dropQueued(localId: string) {
  writeQueue(readQueue().filter((job) => job.localId !== localId));
}

export function online() {
  return typeof navigator === "undefined" || navigator.onLine;
}

function filesDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("agrosmart-files", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveBlob(key: string, blob: Blob) {
  try {
    const db = await filesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      tx.objectStore("files").put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch { /* пълна памет */ }
}

export async function readBlob(key: string) {
  try {
    const db = await filesDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const request = db.transaction("files", "readonly").objectStore("files").get(key);
      request.onsuccess = () => resolve((request.result as Blob) ?? null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

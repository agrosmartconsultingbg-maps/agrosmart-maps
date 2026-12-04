"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { online, readBlob, readQueue, writeQueue } from "@/lib/offline";

export function OfflineBanner() {
  const [off, setOff] = useState(false);
  const [waiting, setWaiting] = useState(0);

  async function flush() {
    const supabase = getSupabaseBrowserClient();
    const jobs = readQueue();
    setWaiting(jobs.length);
    if (!supabase || jobs.length === 0 || !online()) return;
    const left = [];
    for (const job of jobs) {
      const args = { ...job.args };
      let failed = false;
      for (const file of job.files ?? []) {
        const blob = await readBlob(file.blobKey);
        if (!blob) { failed = true; break; }
        const { error: uploadError } = await supabase.storage.from(file.bucket).upload(file.path, blob, { upsert: true });
        if (uploadError) { failed = true; break; }
      }
      if (failed) { left.push(job); continue; }
      if (job.files?.length) {
        const current = Array.isArray(args.p_photos) ? args.p_photos as string[] : [];
        args.p_photos = [...current, ...job.files.map((file) => file.path)];
      }
      const { error } = await supabase.rpc(job.fn, args);
      if (error) left.push(job);
    }
    writeQueue(left);
    setWaiting(left.length);
    if (left.length < jobs.length) window.dispatchEvent(new Event("agrosmart-synced"));
  }

  useEffect(() => {
    const sync = () => { setOff(!online()); void flush(); };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (!off && waiting === 0) return null;
  return (
    <div className="fixed inset-x-0 top-[var(--mobile-top,calc(3rem+env(safe-area-inset-top)))] z-[650] bg-[#234237] px-4 py-2 text-center text-sm text-white lg:static lg:top-auto lg:z-auto">
      {off ? "Офлайн — работиш от запазеното. Промените чакат връзка." : `Изпращам ${waiting} записа.`}
    </div>
  );
}

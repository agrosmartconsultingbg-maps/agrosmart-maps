"use client";

import { useState } from "react";
import { FieldMap } from "@/components/field-map";
import { ZipUpload } from "@/components/zip-upload";
import type { FieldCollection } from "@/types/fields";

export default function HomePage() {
  const [fields, setFields] = useState<FieldCollection | null>(null);

  return (
    <main className="min-h-screen">
      <header className="border-b border-black/10 px-6 py-4">
        <p className="text-xs tracking-[0.2em] uppercase text-[#234237]">
          Агро Смарт Консултинг
        </p>
        <h1 className="mt-1 text-2xl">Карта на полета</h1>
      </header>
      <section className="grid gap-6 p-6 lg:grid-cols-[22rem_1fr]">
        <ZipUpload onLoaded={setFields} />
        <FieldMap data={fields?.geojson ?? null} />
      </section>
    </main>
  );
}

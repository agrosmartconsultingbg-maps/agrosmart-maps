import { FieldMap } from "@/components/field-map";

export default function HomePage() {
  return (
    <main className="min-h-screen">
      <header className="border-b border-black/10 px-6 py-4">
        <p className="text-xs tracking-[0.2em] uppercase text-[#234237]">
          Агро Смарт Консултинг
        </p>
        <h1 className="mt-1 text-2xl">Карта на полета</h1>
      </header>
      <section className="p-6">
        <FieldMap />
      </section>
    </main>
  );
}

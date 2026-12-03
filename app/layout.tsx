import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Агро Смарт Консултинг",
  description: "Карта на полета и дневник на обработки",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="bg">
      <body>{children}</body>
    </html>
  );
}

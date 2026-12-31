import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PRO Improvement Hub",
  description: "Единый центр управления улучшениями продуктов и процессов.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}

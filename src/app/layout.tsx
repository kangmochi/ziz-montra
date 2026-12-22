import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ziz | Composite Flow & Recipe Intelligence",
  description: "Live Montra composite flow, recipe overlap, and supply intelligence on Elysium 99901",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

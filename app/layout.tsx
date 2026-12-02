import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Grape Treasury OPS",
  description:
    "The on-chain operations workspace for Grape DAO. Track Solana treasury accounts without a database.",
  icons: { icon: "/grape-logo.png" },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

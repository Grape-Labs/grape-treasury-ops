import type { Metadata } from "next";
import { siteOrigin } from "@/lib/site-origin";
import "./globals.css";

const title = "Grape Treasury OPS";
const description =
  "The shared workspace for Grape DAO. Track the treasury, review rewards, prepare governance proposals, and pick up where your DAO left off.";
export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin.origin),
  title,
  description,
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: title,
    title,
    description,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [{
      url: "/opengraph-image",
      alt: "Grape Treasury OPS — treasury tracking, reward reviews, governance proposals and shared progress for Grape DAO.",
    }],
  },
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

import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "MY LOVE LANGUAGE — by Krish | Lily of a Thousand Words",
  description:
    "Some feelings are too beautiful for just one language. An interactive multilingual 3D lily experience by Krish.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

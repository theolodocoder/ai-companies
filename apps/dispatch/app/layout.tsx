import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

const sans = Archivo({ subsets: ["latin"], variable: "--font-sans", axes: ["wdth"] });

export const metadata: Metadata = {
  title: { default: "Kestrel Freight Lines", template: "%s | Kestrel" },
  description: "Kestrel's ops console: an AI agent drafts replies, quotes, claims and record changes from customer email, and a dispatcher approves every one.",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}

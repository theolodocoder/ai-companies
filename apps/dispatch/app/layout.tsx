import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

const sans = Archivo({ subsets: ["latin"], variable: "--font-sans", axes: ["wdth"] });

export const metadata: Metadata = {
  title: "Ops inbox | Kestrel Freight Lines",
  description: "Kestrel's ops inbox: an agent reads customer emails, checks shipments and drafts replies, and a dispatcher approves every change.",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}

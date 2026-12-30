import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "@fontsource-variable/schibsted-grotesk";
import "./globals.css";

export const metadata: Metadata = {
  title: "Snaglist: find what to fix on any web page",
  description: "Enter a web page and get a plain list of its search, speed and content problems, with the three fixes to make first.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <header className="site-header"><Link href="/">Snaglist</Link></header>
        <main>{children}</main>
      </body>
    </html>
  );
}

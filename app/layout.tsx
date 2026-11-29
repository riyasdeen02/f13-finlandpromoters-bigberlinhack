import type { Metadata } from "next";
import { Bowlby_One, Figtree } from "next/font/google";
import "./globals.css";

/* Lateral (display) substitute. */
const display = Bowlby_One({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-bowlby",
});

/* Aeonik Pro (UI and body) substitute. */
const sans = Figtree({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-figtree",
});

export const metadata: Metadata = {
  title: "Oddchestra",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";
import "./game-cursors.css";
export const metadata: Metadata = { title: "Lạc Dương", icons: { icon: "/assets/favicon.svg" } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="vi"><head><meta name="theme-color" content="#142f4d"/><link rel="stylesheet" href="/assets/fonts/fonts.css"/><link rel="stylesheet" href="/assets/fonts-v2/fonts.css"/></head><body>{children}</body></html>; }

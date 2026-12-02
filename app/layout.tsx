import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import styles from "./layout.module.css";
import { StorefrontChrome } from "@/components/providers/StorefrontChrome";
import { MetaPixel } from "@/components/analytics/MetaPixel";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ITMINAAN | Handcrafted Pakistani Handbags",
  description:
    "Discover ITMINAAN — beautifully handcrafted Pakistani handbags featuring traditional block printing, mirror work and tassel detailing. COD available across Pakistan.",
  openGraph: {
    title: "ITMINAAN | Handcrafted Pakistani Handbags",
    description:
      "Traditional block printing, mirror work & tassel detailing. Delivered across Pakistan. Rs. 1,300.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body suppressHydrationWarning className={styles.body}>
        <MetaPixel />
        <StorefrontChrome>{children}</StorefrontChrome>
      </body>
    </html>
  );
}

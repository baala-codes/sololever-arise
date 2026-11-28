import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Nav } from "@/components/nav";
import { Scene } from "@/components/scene";

export const metadata: Metadata = {
  title: "ARISE — Personal Leveling System",
  description: "A single-user operating system for one hunter.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "ARISE", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#F2ECE0",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full" suppressHydrationWarning>
      <body className="min-h-full">
        <div className="flex min-h-dvh flex-col-reverse md:flex-row">
          <main className="min-w-0 flex-1 px-4 py-5 pb-24 md:px-7 md:py-7 md:pb-10">
            <div className="mx-auto w-full max-w-[1440px]">{children}</div>
          </main>
          <Suspense fallback={<div className="hidden w-40 shrink-0 md:block" />}>
            <Scene />
            <Nav />
          </Suspense>
        </div>
      </body>
    </html>
  );
}

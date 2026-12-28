import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono } from "next/font/google"

import { ServiceWorker } from "@/components/pwa/service-worker"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"

import "./globals.css"

const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  display: "swap",
})

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
})

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Stow: inventory that stays accurate",
    template: "%s · Stow",
  },
  description:
    "Track stock, purchases and orders across every location, with counts that stay accurate and alerts before you run out.",
  openGraph: {
    type: "website",
    siteName: "Stow",
    title: "Stow: inventory that stays accurate",
    description:
      "Track stock, purchases and orders across every location, with counts that stay accurate and alerts before you run out.",
    images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image" },
  // Installable app (PWA). Icons live in public/. The iPhone home-screen icon
  // is a static file rather than app/apple-icon.png, which Next would bundle
  // into the Cloudflare Worker.
  applicationName: "Stow",
  // Setting `icons` here replaces the app/icon.svg file convention, so the
  // favicon is listed too.
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Stow",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
}

export const viewport: Viewport = {
  // Shrinks the layout viewport when the soft keyboard comes up, instead of
  // leaving it full height and letting the keyboard cover the bottom of the
  // page. Form sheets pin their action bar to the bottom, so without this the
  // Save button on a phone ends up behind the keyboard.
  interactiveWidget: "resizes-content",
  // Matches --background in globals.css, so the phone's status bar blends in.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfa" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
        >
          Skip to content
        </a>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster richColors />
          <ServiceWorker />
        </ThemeProvider>
      </body>
    </html>
  )
}

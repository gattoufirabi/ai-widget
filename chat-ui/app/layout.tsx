import type { Metadata, Viewport } from "next"
import { DM_Sans } from "next/font/google"

import "./globals.css"
import { cn } from "@/lib/utils"

const fontSans = DM_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-sans",
})

export const metadata: Metadata = {
  title: "Website assistant",
  description: "AI assistant for this website.",
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { width: "device-width", initialScale: 1 }

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("font-sans antialiased", fontSans.variable)}
    >
      {/* ThemeProvider lives in each page: /embed forces the host site's theme. */}
      <body>{children}</body>
    </html>
  )
}

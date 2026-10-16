import React from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ThemeProvider } from "next-themes";
import NextTopLoader from "nextjs-toploader";
import { DM_Sans } from "next/font/google";

import "./globals.css";

import { cn } from "@/lib/utils";
import { fontVariables } from "@/lib/fonts";
import { ActiveThemeProvider } from "@/components/active-theme";
import { DEFAULT_THEME } from "@/lib/themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "Website assistant · Admin", template: "%s · Website assistant" },
  robots: { index: false, follow: false }
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const themeSettings = {
    preset: (cookieStore.get("theme_preset")?.value ?? DEFAULT_THEME.preset) as any,
    color: (cookieStore.get("theme_color")?.value ?? DEFAULT_THEME.color) as any,
    chartPreset: (cookieStore.get("theme_chart_preset")?.value ?? DEFAULT_THEME.chartPreset) as any,
    scale: (cookieStore.get("theme_scale")?.value ?? DEFAULT_THEME.scale) as any,
    radius: (cookieStore.get("theme_radius")?.value ?? DEFAULT_THEME.radius) as any,
    contentLayout: (cookieStore.get("theme_content_layout")?.value ??
      DEFAULT_THEME.contentLayout) as any,
    sidebarVariant: (cookieStore.get("theme_sidebar_variant")?.value ??
      DEFAULT_THEME.sidebarVariant) as any,
    sidebarCollapsible: (cookieStore.get("theme_sidebar_collapsible")?.value ??
      DEFAULT_THEME.sidebarCollapsible) as any,
    font: (cookieStore.get("theme_font")?.value ?? DEFAULT_THEME.font) as any,
    displayFont: (cookieStore.get("theme_display_font")?.value ?? DEFAULT_THEME.displayFont) as any
  };

  const bodyAttributes = Object.fromEntries(
    Object.entries(themeSettings)
      .filter(([, value]) => value)
      .map(([key, value]) => [`data-theme-${key.replace(/([A-Z])/g, "-$1").toLowerCase()}`, value])
  );

  return (
    <html lang="en" suppressHydrationWarning className={cn("font-sans", dmSans.variable)}>
      <body
        suppressHydrationWarning
        className={cn("bg-background group/layout font-sans", fontVariables)}
        {...bodyAttributes}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          <ActiveThemeProvider initialTheme={themeSettings}>
            <TooltipProvider>
              {children}
              <Toaster position="top-center" richColors />
              <NextTopLoader color="var(--primary)" showSpinner={false} height={2} />
            </TooltipProvider>
          </ActiveThemeProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

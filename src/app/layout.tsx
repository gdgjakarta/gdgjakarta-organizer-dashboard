import type { ReactNode } from "react";

import Script from "next/script";

import type { Metadata, Viewport } from "next";

import { ApiLoggerBoot } from "@/components/api-logger-boot";
import { NavigationProgressProvider } from "@/components/navigation-progress-bar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_CONFIG } from "@/config/app-config";
import { fontVars } from "@/lib/fonts/registry";
import { PREFERENCE_DEFAULTS } from "@/lib/preferences/preferences-config";
import { ThemeBootScript } from "@/scripts/theme-boot";
import { AuthStoreProvider } from "@/stores/auth/auth-provider";
import { PreferencesStoreProvider } from "@/stores/preferences/preferences-provider";

import "./globals.css";
import { MixpanelProvider } from "@/components/mixpanel-provider";

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1e1e1e" },
  ],
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(APP_CONFIG.url),
  title: {
    default: APP_CONFIG.meta.title,
    template: `%s | ${APP_CONFIG.name}`,
  },
  description: APP_CONFIG.meta.description,
  applicationName: APP_CONFIG.name,
  authors: [{ name: APP_CONFIG.name, url: APP_CONFIG.url }],
  creator: APP_CONFIG.name,
  publisher: APP_CONFIG.name,
  keywords: APP_CONFIG.meta.keywords,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: APP_CONFIG.meta.locale,
    alternateLocale: [APP_CONFIG.meta.alternateLocale],
    url: APP_CONFIG.url,
    siteName: APP_CONFIG.meta.siteName,
    title: {
      default: APP_CONFIG.meta.title,
      template: `%s | ${APP_CONFIG.name}`,
    },
    description: APP_CONFIG.meta.description,
    images: [
      {
        url: APP_CONFIG.meta.ogImage,
        width: 1200,
        height: 630,
        alt: APP_CONFIG.meta.ogImageAlt,
        type: "image/png",
      },
    ],
  },
  // Next's openGraph type has no `logo` field, so emit og:logo manually.
  other: {
    "og:logo": new URL("/favicon/android-chrome-512x512.png", APP_CONFIG.url).toString(),
  },
  twitter: {
    card: "summary_large_image",
    site: APP_CONFIG.meta.twitterHandle,
    creator: APP_CONFIG.meta.twitterHandle,
    title: {
      default: APP_CONFIG.meta.title,
      template: `%s | ${APP_CONFIG.name}`,
    },
    description: APP_CONFIG.meta.description,
    images: [
      {
        url: APP_CONFIG.meta.ogImage,
        width: 1200,
        height: 630,
        alt: APP_CONFIG.meta.ogImageAlt,
      },
    ],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/favicon/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/favicon/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/favicon/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: ["/favicon.ico"],
  },
  manifest: "/favicon/site.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: APP_CONFIG.name,
  },
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
};

import { MaintenanceGate } from "@/components/maintenance/maintenance-gate";
import { DEFAULT_MAINTENANCE_CONFIG } from "@/config/maintenance-config";
import { isExecutiveOrganizer } from "@/lib/auth-roles";
import { getVerifiedSessionRole } from "@/server/auth-guard";
import { getMaintenanceConfigServer } from "@/server/firestore-admin";

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const { theme_mode, theme_preset, content_layout, navbar_style, sidebar_variant, sidebar_collapsible, font } =
    PREFERENCE_DEFAULTS;

  let initialMaintenance = DEFAULT_MAINTENANCE_CONFIG;
  let isOrganizer = false;

  try {
    const role = await getVerifiedSessionRole();
    isOrganizer = isExecutiveOrganizer(role);
    initialMaintenance = await getMaintenanceConfigServer();
  } catch (err) {
    console.warn("[RootLayout] Could not retrieve server maintenance config:", err);
  }

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      data-theme-mode={theme_mode}
      data-theme-preset={theme_preset}
      data-content-layout={content_layout}
      data-navbar-style={navbar_style}
      data-sidebar-variant={sidebar_variant}
      data-sidebar-collapsible={sidebar_collapsible}
      data-font={font}
      suppressHydrationWarning
    >
      <head>
        {/* Prevent Dark Reader extension from modifying DOM attributes before React hydration */}
        <meta name="darkreader-lock" />
      </head>
      <body className={`${fontVars} min-h-screen antialiased`}>
        {/* Applies theme and layout preferences on load to avoid flicker and unnecessary server rerenders. */}
        <ThemeBootScript />
        <ApiLoggerBoot />
        <TooltipProvider>
          <AuthStoreProvider>
            <MixpanelProvider />
            <PreferencesStoreProvider initialValues={PREFERENCE_DEFAULTS}>
              <NavigationProgressProvider>
                <MaintenanceGate initialConfig={initialMaintenance} initialIsOrganizer={isOrganizer}>
                  {children}
                </MaintenanceGate>
                <Toaster closeButton />
              </NavigationProgressProvider>
            </PreferencesStoreProvider>
          </AuthStoreProvider>
        </TooltipProvider>
        {/* Cloudflare Web Analytics */}
        <Script
          type="module"
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon='{"token": "47c99f8f97fd44689a4e81ec4e4fdb24"}'
        />
        {/* End Cloudflare Web Analytics */}
      </body>
    </html>
  );
}

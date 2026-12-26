import { Inter } from "next/font/google";
import { cookies } from "next/headers";

import { AppProviders } from "@nexus-tools/design-system/components/app-providers";
import { THEME_STORAGE_KEY } from "@nexus-tools/design-system/lib/theme";

import type { Metadata, Viewport } from "next";

const inter = Inter({ subsets: ["latin"] });

/** Every app's root layout exports this as its `viewport`. */
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false };

/** The page details an app's root layout exports as its `metadata`. */
export function appMetadata(title: string, description: string, keywords?: string[]): Metadata {
  return {
    metadataBase: new URL(process.env.NEXTAUTH_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")),
    title,
    description,
    keywords,
    manifest: "/site.webmanifest",
    openGraph: { type: "website", url: "/", title, description, images: [{ url: "/og-image.png", width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image" },
    verification: { other: { "msvalidate.01": "F880277201EB0168D24B534ADC14C549" } },
  };
}

/** Every app's root layout: font, theme, session and toasts. The app imports its own globals.css, and may pass the class of a font of its own. */
export async function AppLayout({ children, font = inter.className }: { children: React.ReactNode; font?: string }) {
  /*
    Resolve the theme on the server so `.dark` is in the initial HTML and an
    explicit choice never flashes. `ThemeProvider` mirrors its `localStorage`
    value into this cookie for exactly this read.

    Deliberately no inline `<script>`: React 19 warns on script elements
    rendered by a component (`next/script` included), and this needs none.
    `system` is the one case the server cannot resolve — the OS preference
    isn't sent with the request — so it stays light until the provider's
    effect corrects it. The default is light, so that path is the rare one.
  */
  const theme = (await cookies()).get(THEME_STORAGE_KEY)?.value;
  return (
    <html lang="en" className={theme === "dark" ? "dark" : undefined}>
      <body className={font}>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}

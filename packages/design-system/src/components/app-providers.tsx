"use client";

import { SessionProvider } from "@nexus-tools/auth/session-provider";

import { ThemeProvider } from "@nexus-tools/design-system/components/theme-provider";
import { Toaster } from "@nexus-tools/design-system/components/ui/sonner";

/** What every app's root layout wraps its pages in: sign-in session, theme and toasts. */
export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider>
        {children}
        <Toaster />
      </ThemeProvider>
    </SessionProvider>
  );
}

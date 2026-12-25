"use client";

import { SessionProvider as NextAuthSessionProvider } from "next-auth/react";

import type { ReactNode } from "react";

interface SessionProviderProps {
  children: ReactNode;
}

export function SessionProvider({ children }: SessionProviderProps) {
  return (
    // Refreshes a signed-in session while the page stays open; it ends an hour after the last refresh.
    <NextAuthSessionProvider basePath="/api/auth" refetchInterval={600}>
      {children}
    </NextAuthSessionProvider>
  );
}

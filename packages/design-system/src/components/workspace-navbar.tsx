"use client";

import { getPublicKeycloakConfig, type PublicKeycloakConfig } from "@nexus-tools/auth";
import { LogIn, LogOut, User } from "lucide-react";
import { signOut, useSession } from "next-auth/react";
import { useEffect } from "react";
import { toast } from "sonner";

import { AppHeader } from "@nexus-tools/design-system/components/ui/app-header";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import {
  ConnectionStatus,
  type ConnectionState,
} from "@nexus-tools/design-system/components/ui/connection-status";
import { ThemeToggle } from "@nexus-tools/design-system/components/ui/theme-toggle";

// Caught so a missing NEXT_PUBLIC_* var only limits logout instead of 500ing every page.
const keycloak: PublicKeycloakConfig | null = (() => {
  try {
    return getPublicKeycloakConfig();
  } catch (error) {
    console.error(error);
    return null;
  }
})();

interface WorkspaceNavbarProps {
  /** App name. Used as the brand when there is no logo, and as the logo's alt text. */
  title: string;
  /** Logo shown instead of the title. */
  logoSrc?: string;
  /** Logo for dark mode. Omit if `logoSrc` already reads on both backgrounds. */
  logoSrcDark?: string;
  connectionState?: ConnectionState;
  connectionLabel?: string;
  /** App-specific controls, shown before the theme switch. */
  actions?: React.ReactNode;
  /** Awaited before logging out, e.g. to save the open project. */
  onBeforeLogout?: () => Promise<unknown>;
}

export function WorkspaceNavbar({
  title,
  logoSrc,
  logoSrcDark,
  connectionState = "disconnected",
  connectionLabel = "ESP32 connected",
  actions,
  onBeforeLogout,
}: WorkspaceNavbarProps) {
  const { data: session, status } = useSession();
  // A session whose refresh failed still reads as "authenticated".
  const isSignedIn = status === "authenticated" && !session?.error;

  // Set by the auth proxy; removed so a reload doesn't show the toast again.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("authError")) return;
    toast.error("Sign-in didn't complete. You can keep working as a guest or try again.");
    url.searchParams.delete("authError");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  // Via /login, not signIn(), so this and the login gate share one entry point.
  const handleSignIn = () => {
    const { pathname, search, hash } = window.location;
    window.location.assign(`/login?callbackUrl=${encodeURIComponent(pathname + search + hash)}`);
  };

  const handleLogout = async () => {
    await onBeforeLogout?.();
    if (!keycloak) {
      await signOut({ callbackUrl: "/" });
      return;
    }
    await signOut({ redirect: false });
    const postLogout = `${window.location.origin}/login`;
    const logoutUrl = new URL(
      `${keycloak.keycloakUrl}/realms/${keycloak.realm}/protocol/openid-connect/logout`
    );
    logoutUrl.searchParams.set("post_logout_redirect_uri", postLogout);
    logoutUrl.searchParams.set("client_id", keycloak.clientId);
    if (session?.idToken) {
      logoutUrl.searchParams.set("id_token_hint", session.idToken);
    }
    window.location.assign(logoutUrl.toString());
  };

  return (
    <AppHeader
      brand={
        // A plain <img>, not next/image: a fixed-height brand mark gains nothing from the optimisation pipeline.
        logoSrc ? (
          logoSrcDark ? (
            // Both carry the alt text: whichever is hidden is `display: none`, which takes it out of
            // the accessibility tree, so exactly one is announced in either theme.
            <>
              <img src={logoSrc} alt={title} className="h-8 max-w-full object-contain object-left dark:hidden" />
              <img src={logoSrcDark} alt={title} className="hidden h-8 max-w-full object-contain object-left dark:block" />
            </>
          ) : (
            <img src={logoSrc} alt={title} className="h-8 max-w-full object-contain object-left" />
          )
        ) : (
          <span className="text-base font-semibold">{title}</span>
        )
      }
      actions={
        <>
          {actions}
          {connectionState === "connected" && (
            <ConnectionStatus state="connected" label={connectionLabel} readOnly />
          )}
          <ThemeToggle />
          {/* Nothing while loading, so Sign in doesn't flash for signed-in users. */}
          {status === "loading" ? null : isSignedIn ? (
            <>
              <span
                role="img"
                aria-label={`Signed in as ${session.user?.name}`}
                title={`Signed in as ${session.user?.name}`}
                className="border-brand-teal text-brand-teal flex size-7 shrink-0 items-center justify-center rounded-full border-2"
              >
                <User aria-hidden="true" className="size-4" />
              </span>
              <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Log out">
                <LogOut aria-hidden="true" />
                <span className="hidden sm:inline">Log out</span>
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" onClick={handleSignIn} aria-label="Sign in">
              <LogIn aria-hidden="true" />
              <span className="hidden sm:inline">Sign in</span>
            </Button>
          )}
        </>
      }
    />
  );
}

"use client";

import { LogIn, LogOut, User } from "lucide-react";

import { AppHeader } from "@nexus-tools/design-system/components/ui/app-header";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import {
  ConnectionStatus,
  type ConnectionState,
} from "@nexus-tools/design-system/components/ui/connection-status";
import { ThemeToggle } from "@nexus-tools/design-system/components/ui/theme-toggle";
import { useAccount } from "@nexus-tools/design-system/hooks/use-account";

interface WorkspaceNavbarProps {
  /** App name. Used as the brand when there is no logo, and as the logo's alt text. */
  title: string;
  /** Logo shown instead of the title. */
  logoSrc?: string;
  /** Logo for dark mode. Omit if `logoSrc` already reads on both backgrounds. */
  logoSrcDark?: string;
  /** Links to other pages, beside the logo. */
  nav?: React.ReactNode;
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
  nav,
  connectionState = "disconnected",
  connectionLabel = "ESP32 connected",
  actions,
  onBeforeLogout,
}: WorkspaceNavbarProps) {
  const { status, isSignedIn, name, signIn, logOut } = useAccount(onBeforeLogout);

  return (
    <AppHeader
      // Above a workspace, which doesn't scroll under it, the header has no ground of its own.
      borderless={!nav}
      className={nav ? undefined : "bg-transparent backdrop-blur-none supports-[backdrop-filter]:bg-transparent"}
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
      nav={nav}
      actions={
        <div className={nav ? "contents" : "glass bg-muted/40 flex items-center gap-2 rounded-2xl p-1 shadow-none backdrop-filter-none"}>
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
                aria-label={`Signed in as ${name}`}
                title={`Signed in as ${name}`}
                className="border-brand-teal text-brand-teal flex size-7 shrink-0 items-center justify-center rounded-full border-2"
              >
                <User aria-hidden="true" className="size-4" />
              </span>
              <Button variant="ghost" size="sm" onClick={logOut} aria-label="Log out">
                <LogOut aria-hidden="true" />
                <span className="hidden sm:inline">Log out</span>
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" onClick={signIn} aria-label="Sign in">
              <LogIn aria-hidden="true" />
              <span className="hidden sm:inline">Sign in</span>
            </Button>
          )}
        </div>
      }
    />
  );
}

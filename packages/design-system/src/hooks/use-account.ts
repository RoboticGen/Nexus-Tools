"use client";

import { getPublicKeycloakConfig, type PublicKeycloakConfig } from "@nexus-tools/auth";
import { signOut, useSession } from "next-auth/react";
import { useEffect } from "react";
import { toast } from "sonner";

// Caught so a missing NEXT_PUBLIC_* var only limits logout instead of 500ing every page.
const keycloak: PublicKeycloakConfig | null = (() => {
  try {
    return getPublicKeycloakConfig();
  } catch (error) {
    console.error(error);
    return null;
  }
})();

/** Signing in and out, for every app's header. */
export function useAccount(onBeforeLogout?: () => Promise<unknown>) {
  const { data: session, status } = useSession();

  // Set by the auth proxy; removed so a reload doesn't show the toast again.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("authError")) return;
    toast.error("Sign-in didn't complete. You can keep working as a guest or try again.");
    url.searchParams.delete("authError");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  // Via /login, not signIn(), so this and the login gate share one entry point.
  const signIn = () => {
    const { pathname, search, hash } = window.location;
    window.location.assign(`/login?callbackUrl=${encodeURIComponent(pathname + search + hash)}`);
  };

  const logOut = async () => {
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

  return {
    status,
    // A session whose refresh failed still reads as "authenticated".
    isSignedIn: status === "authenticated" && !session?.error,
    name: session?.user?.name,
    signIn,
    logOut,
  };
}

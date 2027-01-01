"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { useAccount } from "@nexus-tools/design-system/hooks/use-account";
import { LogIn } from "lucide-react";

export function SignInButton() {
  const { signIn } = useAccount();
  return (
    <Button size="lg" onClick={signIn}>
      <LogIn aria-hidden="true" />
      Sign in
    </Button>
  );
}

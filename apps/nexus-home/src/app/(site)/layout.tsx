import { FloatingToys } from "@nexus-tools/design-system/components/floating-toys";

import { SiteHeader } from "@/components/site-header";

/** The header and the toys stay while the page changes. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <div aria-hidden="true" className="glow fixed inset-0 -z-10" />
      <FloatingToys />
      <SiteHeader />
      {children}
    </div>
  );
}

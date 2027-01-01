"use client";

import { useSnowfall } from "@nexus-tools/design-system/components/snowfall";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { WorkspaceNavbar } from "@nexus-tools/design-system/components/workspace-navbar";
import { CircuitBoard, Code, Gamepad2, House, Puzzle } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { TOOLS } from "@/lib/tools";

const ICONS = { "obo-code": Code, "obo-blocks": Puzzle, "obo-playground": Gamepad2, "obo-lab": CircuitBoard };
const LINKS = [{ href: "/", label: "Home", Icon: House }, ...TOOLS.map(({ id, short }) => ({ href: `/${id}`, label: short, Icon: ICONS[id] }))];

/** The tools' own header, with links to this site's pages. On a phone the links have a row of their own under it. */
export function SiteHeader() {
  const path = usePathname();
  const snowfall = useSnowfall();
  const links = LINKS.map(({ href, label, Icon }) => (
    <Button key={href} asChild variant="ghost" size="sm" className="aria-[current]:bg-accent max-lg:px-1.5 max-[26rem]:[&_svg]:hidden md:max-lg:[&_svg]:hidden">
      {/* Not prefetched: these pages read the database. */}
      <Link href={href} prefetch={false} aria-current={href === path ? "page" : undefined}>
        <Icon aria-hidden="true" />
        {label}
      </Link>
    </Button>
  ));
  return (
    <>
      <WorkspaceNavbar
        title="Nexus Tools"
        logoSrc="/brand/nexus-tools-wordmark.svg"
        actions={snowfall.button}
        // In the middle of the bar, or on a tablet, of the room beside the logo.
        nav={<div className="hidden w-full justify-center gap-1 md:flex lg:absolute lg:top-1/2 lg:left-1/2 lg:w-auto lg:-translate-1/2">{links}</div>}
      />
      <nav aria-label="Pages" className="flex justify-between px-2 pt-2 sm:justify-start sm:gap-2 md:hidden">
        {links}
      </nav>
      {snowfall.snow}
    </>
  );
}

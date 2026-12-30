import { Avatar } from "@nexus-tools/design-system/components/avatar";
import { ThemedImage } from "@nexus-tools/design-system/components/themed-image";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { cn } from "@nexus-tools/design-system/lib/utils";
import { ArrowUpRight, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";

import { Boxed, Key, Lead } from "@/components/emphasis";
import { Page } from "@/components/page";
import { Pane } from "@/components/pane";
import { Projects } from "@/components/projects";
import { TOOLS } from "@/lib/tools";
import { getUser, listProjects } from "@/server/projects";
import { toolLink } from "@/server/tool-links";

type Props = { params: Promise<{ tool: string }> };

const find = async ({ params }: Props) => {
  const { tool } = await params;
  return TOOLS.find(({ id }) => id === tool) ?? notFound();
};

export async function generateMetadata(props: Props) {
  return { title: `${(await find(props)).name} projects | Nexus Tools` };
}

export default async function ToolProjects(props: Props) {
  const { id, name } = await find(props);
  const user = await getUser();
  const signedIn = user !== null;
  const projects = user?.canSave ? await listProjects(user.id, id) : [];
  const open = { href: toolLink(id, signedIn), label: `Open ${name}` };
  // Someone signed in with another role can use the tool, but has no projects.
  const start = signedIn && !user.canSave ? null : { href: toolLink(id, signedIn, "new"), label: "Start a project" };

  return (
    <Page>
      <div className="space-y-8">
        <Pane
          className="px-6 py-8 sm:px-12 sm:py-12 md:min-h-64"
          behind={!!projects?.length && <Avatar tool={id} className="absolute right-12 bottom-[4.5rem] w-44 max-md:hidden" />}
          island={
            <div className="flex flex-wrap gap-2">
              {start && (
                <Button asChild size="lg" className="flex-1">
                  <a href={start.href}>
                    <Plus aria-hidden="true" />
                    New project
                  </a>
                </Button>
              )}
              <Button asChild size="lg" variant="outline" className="flex-1">
                <a href={open.href}>
                  {open.label}
                  <ArrowUpRight aria-hidden="true" />
                </a>
              </Button>
            </div>
          }
        >
          <ViewTransition name={`${id}-wordmark`} share="auto" default="none">
            <span className="inline-block">
              <img src={`/brand/${id}-wordmark-dark.webp`} alt="" className="h-9 max-w-full object-contain object-left" />
            </span>
          </ViewTransition>
          <h1 className="mt-4 text-3xl leading-tight font-bold tracking-tight sm:text-4xl">
            Your {name} <Boxed>projects</Boxed>
          </h1>
          <Lead>
            Everything you <Key>save</Key> in {name} lives here. <Key>Open</Key> a project to carry on, or <Key>start</Key> something new.
          </Lead>
        </Pane>
        <Projects user={user} projects={projects} tool={id} start={start ?? open} />
        <section aria-labelledby="others">
          <h2 id="others" className="mb-4 text-xl font-bold">
            Try the other tools
          </h2>
          <div className="grid gap-3 lg:grid-cols-3">
            {TOOLS.filter((tool) => tool.id !== id).map((tool) => (
              <Link key={tool.id} href={`/${tool.id}`} prefetch={false} className={cn(tool.tint, "glass focus-ring flex items-end justify-between gap-4 overflow-hidden rounded-3xl pl-6 transition-[filter] duration-200 hover:brightness-95 dark:hover:brightness-125")}>
                <div className="self-center py-6">
                  <ThemedImage src={`/brand/${tool.id}-wordmark.webp`} alt={tool.name} className="h-7 object-contain object-left dark:drop-shadow-[0_0_1px_rgb(2_47_73/0.9)]" />
                  <p className="text-muted-foreground mt-3 text-sm leading-relaxed dark:text-brand-ink">{tool.about}</p>
                </div>
                <Avatar tool={tool.id} className="w-36 shrink-0 lg:w-28" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </Page>
  );
}

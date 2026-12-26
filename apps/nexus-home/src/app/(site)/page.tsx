import { Avatar } from "@nexus-tools/design-system/components/avatar";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { cn } from "@nexus-tools/design-system/lib/utils";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { ViewTransition } from "react";

import { CenterSections } from "@/components/center-sections";
import { Boxed, Key } from "@/components/emphasis";
import { Page } from "@/components/page";
import { Pane } from "@/components/pane";
import { Projects } from "@/components/projects";
import { SiteFooter } from "@/components/site-footer";
import { ThemedImage } from "@/components/themed-image";
import { ToolBlock } from "@/components/tool-block";
import { ToolShow } from "@/components/tool-show";
import { TOOLS } from "@/lib/tools";
import { getStudent, latestProjects } from "@/server/projects";
import { toolLink } from "@/server/tool-links";

const TITLE = "text-2xl font-bold tracking-tight sm:text-3xl";

export default async function Home() {
  const student = await getStudent();
  const signedIn = student !== null;
  const projects = student ? await latestProjects(student) : [];
  const tools = TOOLS.map((tool) => ({ ...tool, href: toolLink(tool.id, signedIn) }));

  return (
    <>
      <Page>
        <Pane
          bare
          cut="bl"
          className="pointer-events-none px-6 pt-10 pb-64 *:pointer-events-auto sm:px-12 sm:pt-16 md:min-h-[27rem] md:pb-36"
          behind={<Avatar tool="obo-code" className="absolute bottom-24 left-1/2 w-56 -translate-x-1/2 md:right-8 md:w-72 md:bottom-[4.75rem] md:left-auto md:translate-x-0 lg:right-8 lg:bottom-0 lg:w-[25rem]" />}
          island={
            <nav aria-label="Tools on this page" className="flex justify-between gap-3 max-sm:gap-2 md:max-lg:*:flex-1 md:max-lg:*:justify-center">
              {tools.map(({ id, name, tint }) => (
                <a key={id} href={`#${id}`} className={cn(tint, "glass focus-ring flex h-16 min-w-0 items-center rounded-3xl px-4 transition-[filter] duration-200 hover:brightness-95 max-sm:h-14 max-sm:px-2.5 dark:hover:brightness-125")}>
                  <ThemedImage src={`/brand/${id}-wordmark.webp`} alt={name} className="h-6 max-w-full object-contain max-sm:h-4.5 dark:drop-shadow-[0_0_1px_rgb(2_47_73/0.9)]" />
                </a>
              ))}
            </nav>
          }
        >
          <h1 className="max-w-md text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
            What will you <Boxed>build</Boxed> today?
          </h1>
          <p className="mt-4 max-w-md leading-relaxed text-white/85 sm:text-lg md:max-lg:max-w-xs">
            <Key>Write</Key> Python, <Key>snap</Key> blocks together or <Key>drive</Key> a robot car in 3D. You don&apos;t need an account to start.
          </p>
          <div className="mt-6 flex w-fit flex-wrap gap-2">
            <Button asChild variant="secondary" size="lg">
              <a href={`#${TOOLS[0].id}`}>
                See the tools
                <ArrowDown aria-hidden="true" />
              </a>
            </Button>
            <Button asChild variant="ghost" size="lg" className="border-white/45 bg-white/12 hover:bg-white/25 hover:text-white dark:hover:bg-white/25">
              <a href="#projects">Your projects</a>
            </Button>
          </div>
        </Pane>

        <div className="space-y-20 sm:space-y-28">
          {tools.map(({ id, name, about, href }, index) => {
            const flip = index % 2 === 1;
            return (
              <section key={id} id={id} aria-label={name} className={cn("grid grid-cols-1 scroll-mt-14 gap-3", flip ? "lg:grid-cols-[1.7fr_1fr]" : "lg:grid-cols-[1fr_1.7fr]")}>
                <ToolBlock tool={id} className={cn(flip && "lg:order-last")}>
                  <h2>
                    <ViewTransition name={`${id}-wordmark`} share="auto" default="none">
                      <span className="inline-block">
                        <ThemedImage src={`/brand/${id}-wordmark.webp`} alt={name} className="h-10 max-w-full object-contain object-left" />
                      </span>
                    </ViewTransition>
                  </h2>
                  <p className="text-muted-foreground mt-4 max-w-sm text-sm leading-relaxed sm:text-base">{about}</p>
                  <div className="mt-6 flex flex-wrap gap-2">
                    <Button asChild size="lg">
                      <a href={href}>
                        Open {name}
                        <ArrowUpRight aria-hidden="true" />
                      </a>
                    </Button>
                    <Button asChild size="lg" variant="outline">
                      <Link href={`/${id}`} prefetch={false}>
                        Your projects
                      </Link>
                    </Button>
                  </div>
                </ToolBlock>
                <ToolShow tool={id} cut={flip ? "br" : "bl"} />
              </section>
            );
          })}
        </div>

        <section id="projects" aria-labelledby="projects-title" className="scroll-mt-14">
          <h2 id="projects-title" className={cn(TITLE, "mb-6")}>
            Your latest projects
          </h2>
          <Projects signedIn={signedIn} projects={projects} tool="obo-blocks" start={{ href: `#${TOOLS[0].id}`, label: "Pick a tool" }} />
        </section>

        <Pane
          className="p-4 pb-44 md:px-0 md:py-12"
          behind={
            <>
              <Avatar tool="obo-blocks" className="absolute bottom-0 left-1/2 w-60 -translate-x-1/2 md:left-[2%] md:w-80 md:translate-x-0" />
              <Avatar tool="obo-playground" className="absolute right-[2%] bottom-0 w-80 max-md:hidden" />
            </>
          }
        >
          <div className="glass bg-pane/50 mx-auto max-w-lg rounded-3xl lg:max-w-2xl px-6 py-10 text-center">
            <h2 className={TITLE}>Ready to make something?</h2>
            <p className="mt-3 text-sm leading-relaxed sm:text-base">Open a tool and start. Everything runs in your browser.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {tools.map(({ id, name, href }) => (
                <Button key={id} asChild variant="secondary" size="lg">
                  <a href={href}>
                    {name}
                    <ArrowUpRight aria-hidden="true" />
                  </a>
                </Button>
              ))}
            </div>
          </div>
        </Pane>
      </Page>
      <SiteFooter />
      <CenterSections />
    </>
  );
}

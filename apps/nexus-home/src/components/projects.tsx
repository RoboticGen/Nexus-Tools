import { Avatar } from "@nexus-tools/design-system/components/avatar";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "@nexus-tools/design-system/components/ui/card";
import { Folder } from "lucide-react";

import { TOOLS, type ProjectCard, type ToolId } from "@/lib/tools";

import { SignInButton } from "./sign-in-button";

import type { User } from "@/server/projects";

interface Props {
  user: User | null;
  /** Null if they can't be reached. */
  projects: ProjectCard[] | null;
  /** The tool whose character says that there are none. */
  tool: ToolId;
  /** Where to go instead. */
  start: { href: string; label: string };
}

/** A student's projects, or why there are none to see. */
export function Projects({ user, projects, tool, start }: Props) {
  if (projects === null) return <p role="alert">Projects can&apos;t be reached right now. Try again.</p>;
  if (!projects.length) {
    return (
      <div className="glass bg-muted/40 flex flex-col items-center gap-x-10 overflow-hidden rounded-3xl px-6 pt-8 text-center sm:flex-row sm:justify-center sm:text-left">
        <div className="sm:pb-8">
          <h3 className="text-2xl font-bold">{user?.canSave ? "Oops, nothing built yet!" : "Oops, no projects to show!"}</h3>
          <p className="text-muted-foreground mt-2 max-w-sm text-sm">
            {user?.canSave
              ? "This spot is saved for your first big idea. Go and make it."
              : user
                ? "Projects are available for students, mentors and admins."
                : "Sign in and your saved projects appear here. You can also start building without an account."}
          </p>
          <div className="mt-5 flex flex-wrap gap-2 max-sm:justify-center">
            {!user && <SignInButton />}
            <Button asChild size="lg" variant={user ? "default" : "outline"}>
              <a href={start.href}>{start.label}</a>
            </Button>
          </div>
        </div>
        <Avatar backdrop tool={tool} className="w-60 max-sm:mt-4" />
      </div>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {projects.map(({ id, app, name, files, edited, href }) => (
        <li key={id}>
          <a href={href} className="focus-ring block h-full rounded-xl">
            <Card className="glass bg-card/45 hover:bg-accent h-full transition-colors duration-200">
              <CardContent className="flex items-center gap-3">
                <span className="bg-accent flex size-10 shrink-0 items-center justify-center rounded-lg">
                  <Folder aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0">
                  <CardTitle className="truncate">{name}</CardTitle>
                  <CardDescription>
                    {TOOLS.find((tool) => tool.id === app)?.name}, {files} {files === 1 ? "file" : "files"}, edited {edited}
                  </CardDescription>
                </div>
              </CardContent>
            </Card>
          </a>
        </li>
      ))}
    </ul>
  );
}

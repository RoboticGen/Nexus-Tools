"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@nexus-tools/design-system/components/ui/badge";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Input } from "@nexus-tools/design-system/components/ui/input";
import { LIBRARIES, type Library, type LibraryInfo, type Version } from "@nexus-tools/design-system/lib/library-catalog";

import type { useLibraries } from "@nexus-tools/design-system/hooks/use-libraries";
import type { useProjects } from "@nexus-tools/projects/use-projects";

const dateOf = (version?: Version) => (version?.updated ? new Date(version.updated).toLocaleDateString(undefined, { dateStyle: "medium" }) : "unknown");

const PLACES = { browser: "Browser", esp32: "ESP32" };

/** Search the libraries, and install, update or remove them in the open project. Reads their details from GitHub when it is first shown. */
export function LibrariesPanel({
  libraries,
  projects,
  builtIn = [],
}: {
  libraries: ReturnType<typeof useLibraries>;
  projects: ReturnType<typeof useProjects>;
  /** The names of libraries the app already has, which are left out. */
  builtIn?: string[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [info, setInfo] = useState<Record<string, LibraryInfo> | null>(null); // null while loading

  useEffect(() => {
    const view = new IntersectionObserver(([{ isIntersecting }]) => {
      if (!isIntersecting) return;
      view.disconnect();
      fetch("/api/libraries")
        .then((response) => (response.ok ? (response.json() as Promise<Record<string, LibraryInfo>>) : {}))
        .catch(() => ({}))
        .then((details) => {
          setInfo(details);
          if (!Object.keys(details).length) toast.error("Couldn't get the libraries' details from GitHub. You can still install them.");
        });
    });
    view.observe(ref.current!);
    return () => view.disconnect();
  }, []);

  /** The version to install. Without details from GitHub, HEAD is the latest. */
  const versionOf = ({ repo, commit = "HEAD" }: Library) => info?.[repo]?.version ?? { commit };

  const words = search.toLowerCase().split(/\s+/);
  const found = LIBRARIES.filter(({ name, title, repo, runsOn }) => {
    const text = [name, title, repo, info?.[repo]?.description, ...(info?.[repo]?.topics ?? []), ...runsOn].join(" ").toLowerCase();
    return !builtIn.includes(name) && words.every((word) => text.includes(word));
  });

  const install = async (library: Library) => {
    if (!projects.canSave) {
      return toast.error(projects.signedIn ? "Libraries are saved in projects, which are available for students, mentors and admins." : "Sign in to install libraries. They are saved in your projects.");
    }
    if (!projects.openId) return toast.error("Open a project, or save your work as one, to install libraries.");
    setBusy(library.name);
    if (await libraries.install(library, versionOf(library))) projects.changed();
    setBusy(null);
  };

  const remove = (library: Library) => {
    const project = projects.projects?.find((p) => p.id === projects.openId);
    const file = project?.files.find((f) => f.type === "library" && f.name === library.name);
    if (file) void projects.removeFile(file.id);
    else toast.info("This library is still being saved. Try again in a moment.");
  };

  return (
    <div ref={ref} className="flex min-h-0 flex-1 flex-col">
      <div className="border-border border-b p-3">
        <Input type="search" aria-label="Search libraries" placeholder="Search libraries" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <ul aria-label="Libraries" className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {found.map((library) => {
          const next = versionOf(library);
          const installed = libraries.installed.find(({ name }) => name === library.name);
          const outdated = !!installed && next.commit !== "HEAD" && next.commit !== installed.version?.commit;
          return (
            <li key={library.name} className="glass bg-card/60 flex flex-col gap-1.5 rounded-2xl p-3 text-xs shadow-none backdrop-filter-none">
              <p className="text-sm font-medium">{library.title}</p>
              <p className="text-muted-foreground">{info ? info[library.repo]?.description : "Loading from GitHub…"}</p>
              {installed && <p className="text-muted-foreground">Installed version: {dateOf(outdated ? installed.version : { ...next, ...installed.version })}</p>}
              {info && (!installed || outdated) && (
                <p className="text-muted-foreground">
                  {installed ? "New version" : "Version"}: {dateOf(next)}
                </p>
              )}
              <a
                href={`https://github.com/${library.repo}`}
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground truncate underline-offset-4 hover:underline"
              >
                {library.repo}
              </a>
              <div className="flex flex-wrap items-center gap-1">
                {library.runsOn.map((place) => (
                  <Badge key={place} variant="secondary">
                    {PLACES[place]}
                  </Badge>
                ))}
                <div className="ml-auto flex gap-1">
                  {installed && (
                    <Button size="xs" variant="outline" onClick={() => remove(library)}>
                      Remove
                    </Button>
                  )}
                  {(!installed || outdated) && (
                    <Button size="xs" disabled={busy !== null} onClick={() => void install(library)}>
                      {busy === library.name ? "Installing…" : installed ? "Update" : "Install"}
                    </Button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
        {!found.length && <li className="text-muted-foreground p-6 text-center text-xs">No libraries found</li>}
      </ul>
    </div>
  );
}

"use client";

import { Badge } from "@nexus-tools/design-system/components/ui/badge";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Input } from "@nexus-tools/design-system/components/ui/input";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { LIBRARIES, type Library, type LibraryInfo } from "@/libraries/catalog";

import type { useLibraries } from "@/libraries/use-libraries";
import type { useProjects } from "@nexus-tools/projects/use-projects";

const PLACES = { browser: "Browser", esp32: "ESP32" };

/** Search the libraries, and install them in the open project or remove them. Reads their details from GitHub when it is first shown. */
export function LibrariesPanel({ libraries, projects }: { libraries: ReturnType<typeof useLibraries>; projects: ReturnType<typeof useProjects> }) {
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [info, setInfo] = useState<Record<string, LibraryInfo> | null>(null); // null while loading

  useEffect(() => {
    fetch("/api/libraries")
      .then((response) => (response.ok ? (response.json() as Promise<Record<string, LibraryInfo>>) : {}))
      .catch(() => ({}))
      .then((details) => {
        setInfo(details);
        if (!Object.keys(details).length) toast.error("Couldn't get the libraries' details from GitHub. You can still install them.");
      });
  }, []);

  const words = search.toLowerCase().split(/\s+/);
  const found = LIBRARIES.filter(({ name, title, repo, runsOn }) => {
    const text = [name, title, repo, info?.[repo]?.description, ...(info?.[repo]?.topics ?? []), ...runsOn].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });

  const install = async (library: Library) => {
    if (!projects.canSave) {
      return toast.error(projects.signedIn ? "Libraries are saved in projects, which are available for students." : "Sign in to install libraries. They are saved in your projects.");
    }
    if (!projects.openId) return toast.error("Open a project, or save your work as one, to install libraries.");
    setBusy(library.name);
    // Without details, HEAD is the latest version too.
    if (await libraries.install(library, info?.[library.repo]?.commit ?? "HEAD")) projects.changed();
    setBusy(null);
  };

  const remove = (library: Library) => {
    const project = projects.projects?.find((p) => p.id === projects.openId);
    const file = project?.files.find((f) => f.type === "library" && f.name === library.name);
    if (file) void projects.removeFile(file.id);
    else toast.info("This library is still being saved. Try again in a moment.");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-border border-b p-3">
        <Input type="search" aria-label="Search libraries" placeholder="Search libraries" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <ul aria-label="Libraries" className="scrollbar-thin divide-border min-h-0 flex-1 divide-y overflow-y-auto">
        {found.map((library) => (
          <li key={library.name} className="flex flex-col gap-1.5 p-3 text-xs">
            <p className="text-sm font-medium">{library.title}</p>
            <p className="text-muted-foreground">{info ? info[library.repo]?.description : "Loading from GitHub…"}</p>
            {info?.[library.repo] && (
              <p className="text-muted-foreground">
                Latest version: {new Date(info[library.repo].updated).toLocaleDateString(undefined, { dateStyle: "medium" })}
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
              {libraries.installed.includes(library.name) ? (
                <Button size="xs" variant="outline" className="ml-auto" onClick={() => remove(library)}>
                  Remove
                </Button>
              ) : (
                <Button size="xs" className="ml-auto" disabled={busy !== null} onClick={() => void install(library)}>
                  {busy === library.name ? "Installing…" : "Install"}
                </Button>
              )}
            </div>
          </li>
        ))}
        {!found.length && <li className="text-muted-foreground p-6 text-center text-xs">No libraries found</li>}
      </ul>
    </div>
  );
}

import { NextResponse } from "next/server";

import { LIBRARIES, type LibraryInfo } from "@nexus-tools/design-system/lib/library-catalog";

// GitHub answers only 60 questions an hour for one address without a token, and a class shares one.
// So our server asks, and keeps each answer for an hour.
const KEEP = 3600;

async function github<T>(path: string): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  const response = await fetch(`https://api.github.com/repos/${path}`, {
    headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    next: { revalidate: KEEP },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return (await response.json()) as T;
}

/** An app's `app/api/libraries/route.ts`, for `LibrariesPanel`: what GitHub says about each library, by repo. One it can't tell about is left out. */
export async function GET() {
  const info: Record<string, LibraryInfo> = {};
  await Promise.all(
    LIBRARIES.map(async ({ repo, commit = "HEAD" }) => {
      try {
        const [about, version] = await Promise.all([
          github<{ description: string | null; topics?: string[] }>(repo),
          github<{ sha: string; commit: { committer: { date: string } } }>(`${repo}/commits/${commit}`),
        ]);
        info[repo] = { description: about.description, topics: about.topics ?? [], version: { commit: version.sha, updated: version.commit.committer.date } };
      } catch (error) {
        console.error(`No library details for ${repo}:`, error instanceof Error ? error.message : error);
      }
    })
  );
  return NextResponse.json(info);
}

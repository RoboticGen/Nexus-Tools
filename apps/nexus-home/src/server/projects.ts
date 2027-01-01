import "server-only";

import { canSaveProjects } from "@nexus-tools/projects/can-save";
import { db } from "@nexus-tools/projects/db";
import { cookies, headers } from "next/headers";
import { getToken, type GetTokenParams } from "next-auth/jwt";

import { TOOLS, type ProjectCard, type ToolId } from "@/lib/tools";

import { toolLink } from "./tool-links";

export interface User {
  id: string;
  /** Only students, mentors and admins have projects. */
  canSave: boolean;
}

/** Who is signed in, read from the encrypted session cookie, or null for a guest. */
export async function getUser(): Promise<User | null> {
  // Only reads the cookie: refreshing the session here would use up its refresh token, and a page can't save the new one.
  const req = { cookies: await cookies(), headers: await headers() } as unknown as GetTokenParams["req"];
  const token = await getToken({ req });
  return token?.sub && !token.error ? { id: token.sub, canSave: canSaveProjects(token.roles) } : null;
}

const DAY = 24 * 60 * 60 * 1000;
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

function editedLabel(date: Date) {
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / DAY));
  if (days < 7) return relative.format(-days, "day");
  if (days < 30) return relative.format(-Math.floor(days / 7), "week");
  if (days < 365) return relative.format(-Math.floor(days / 30), "month");
  return relative.format(-Math.floor(days / 365), "year");
}

interface Row {
  id: string;
  app: ToolId;
  name: string;
  files: number;
  updated_at: Date;
}

/** Runs `sql` with $1 = the student. Null if the projects can't be read; why is only in the server's log. */
async function read(student: string, sql: string, values: unknown[] = []): Promise<ProjectCard[] | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    const { rows } = await db().query<Row>(sql, [student, ...values]);
    // Only what the page shows leaves the server.
    return rows.map(({ id, app, name, files, updated_at }) => ({ id, app, name, files, edited: editedLabel(updated_at), href: toolLink(app, true, id) }));
  } catch (error) {
    console.error("Projects couldn't be read:", error);
    return null;
  }
}

const COLUMNS = "p.id, p.app, p.name, p.updated_at, (select count(*)::int from project_files f where f.project_id = p.id and f.type <> 'model') as files";

/** All the student's projects in one tool, the last edited first. */
export const listProjects = (student: string, tool: ToolId) =>
  read(student, `select ${COLUMNS} from projects p where p.owner = $1 and p.app = $2 order by p.updated_at desc, p.id`, [tool]);

/** The projects the student edited last, in any of the tools. */
export const latestProjects = (student: string) =>
  read(student, `select ${COLUMNS} from projects p where p.owner = $1 and p.app = any($2) order by p.updated_at desc, p.id limit 6`, [TOOLS.map(({ id }) => id)]);

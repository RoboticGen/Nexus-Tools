import { type NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { Pool } from "pg";

import { canSaveProjects } from "./can-save";

const MAX_NAME = 60;
const MAX_BODY = 2_000_000; // characters
const MAX_MODEL_BODY = 8_000_000; // a 5 MB model as text
const GONE = "That project doesn't exist any more.";
const FILES = "coalesce(json_agg(json_build_object('id', f.id, 'type', f.type, 'name', f.name) order by f.type, f.name) filter (where f.type <> 'model'), '[]')"; // models belong to worlds; the student sees only the worlds
const NEW_FILES = "select p.id, x.type, x.name, x.content from p, jsonb_to_recordset($4::jsonb) as x (type text, name text, content jsonb)";

let pool: Pool | undefined;

function db() {
  if (!pool) {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    // Without a listener, the database closing an idle connection would crash the server.
    pool.on("error", (error) => console.error("Projects database connection lost:", error.message));
  }
  return pool;
}

// no-store: a shared computer's browser must not keep a student's work.
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (status: number, error: string) => reply({ error }, status);

const isName = (name: unknown): name is string => typeof name === "string" && !!name.trim() && name.length <= MAX_NAME;

type Context = { params: Promise<{ path?: string[] }> };
type Body = { name?: unknown; content?: unknown; files?: unknown };

/** An app's `app/api/projects/[[...path]]/route.ts`. Every query is limited to the signed-in student and this app, which can save only these `types` of file. */
export function projectRoutes(app: string, types: string[]) {
  const maxBody = types.includes("model") ? MAX_MODEL_BODY : MAX_BODY;
  const isFile = (file: unknown) => {
    const { type, name, content } = (file ?? {}) as { type?: unknown; name?: unknown; content?: unknown };
    return typeof type === "string" && types.includes(type) && isName(name) && content !== undefined && content !== null;
  };

  /** Runs `sql` with $1 = the student and $2 = the app, and answers with its first row. */
  const first = async (owner: string, sql: string, values: unknown[]) => {
    const { rows } = await db().query(sql, [owner, app, ...values]);
    return rows[0] ? reply(rows[0]) : fail(404, GONE);
  };

  const handle =
    (run: (owner: string, path: string[], body: Body) => Promise<NextResponse>) =>
    async (req: NextRequest, { params }: Context) => {
      // Only this app's own pages may call this, not another site the student has open.
      if (![null, "same-origin"].includes(req.headers.get("sec-fetch-site"))) return fail(403, "Not allowed.");
      const token = await getToken({ req });
      if (!token?.sub || token.error) return fail(401, "You're signed out. Sign in again to save your projects.");
      if (!canSaveProjects(token.roles)) return fail(403, "Only students, mentors and admins can save projects.");
      if (!process.env.DATABASE_URL) return fail(503, "Projects aren't set up on this server.");
      try {
        const text = await req.text();
        if (text.length > maxBody) return fail(413, "That project is too big to save.");
        const body: unknown = text ? JSON.parse(text) : {};
        return await run(token.sub, (await params).path ?? [], (body ?? {}) as Body);
      } catch (error) {
        if (error instanceof SyntaxError) return fail(400, "That project can't be saved.");
        const code = (error as { code?: string }).code;
        if (code === "22P02") return fail(404, GONE); // the id isn't a uuid
        if (code === "23505") return fail(409, "That name is already used.");
        console.error("Projects request failed:", error);
        return fail(500, "Projects can't be reached right now. Try again.");
      }
    };

  return {
    /** `/`: the student's projects, without file contents. `/:id`: one project's files, with them, and its models' names. `/:id/models/:name`: a model's content. */
    GET: handle(async (owner, [id, models, name]) => {
      if (models) {
        return first(
          owner,
          `select f.content from projects p join project_files f on f.project_id = p.id
           where p.owner = $1 and p.app = $2 and p.id = $3 and f.type = 'model' and f.name = $4`,
          [id, name]
        );
      }
      if (id) {
        return first(
          owner,
          `select p.id, coalesce(json_agg(f) filter (where f.type <> 'model'), '[]') as files,
             coalesce(json_agg(f.name) filter (where f.type = 'model'), '[]') as models from projects p left join project_files f on f.project_id = p.id
           where p.owner = $1 and p.app = $2 and p.id = $3 group by p.id`,
          [id]
        );
      }
      const { rows } = await db().query(
        `select p.id, p.name, ${FILES} as files from projects p left join project_files f on f.project_id = p.id
         where p.owner = $1 and p.app = $2 group by p.id order by lower(p.name), p.id`,
        [owner, app]
      );
      return reply(rows);
    }),

    /** `/` { name, files }: a new project. `/:id` { files }: adds files to a project. */
    POST: handle(async (owner, [id], { name, files }) => {
      if (!Array.isArray(files) || !files.length || !files.every(isFile)) return fail(400, "That project can't be saved.");
      if (id) {
        return first(
          owner,
          `with p as (update projects set updated_at = now() where owner = $1 and app = $2 and id = $3 returning id),
           f as (insert into project_files (project_id, type, name, content) ${NEW_FILES}
             on conflict (project_id, type, name) do update set content = excluded.content returning id, type, name)
           select p.id, (select ${FILES} from f) as files from p`,
          [id, JSON.stringify(files)]
        );
      }
      if (!isName(name)) return fail(400, "That project can't be saved.");
      return first(
        owner,
        `with p as (insert into projects (owner, app, name) values ($1, $2, $3) returning id, name),
         f as (insert into project_files (project_id, type, name, content) ${NEW_FILES} returning id, type, name)
         select p.id, p.name, (select ${FILES} from f) as files from p`,
        [name.trim(), JSON.stringify(files)]
      );
    }),

    /** `/:id` { name }: renames a project. `/files/:id` { name } or { content }: renames or saves a file. */
    PATCH: handle(async (owner, path, { name, content }) => {
      if (name !== undefined && !isName(name)) return fail(400, `Use a name of 1 to ${MAX_NAME} letters.`);
      if (path[0] === "files") {
        return first(
          owner,
          `with p as (update projects set updated_at = now()
             where owner = $1 and app = $2 and id = (select project_id from project_files where id = $3) returning id)
           update project_files f set name = coalesce($4, f.name), content = coalesce($5::jsonb, f.content)
           from p where f.id = $3 and f.project_id = p.id returning f.id`,
          [path[1], name?.trim(), content === undefined ? null : JSON.stringify(content)]
        );
      }
      return first(
        owner,
        "update projects set name = coalesce($4, name), updated_at = now() where owner = $1 and app = $2 and id = $3 returning id",
        [path[0], name?.trim()]
      );
    }),

    /** `/:id`: deletes a project and its files. `/files/:id`: deletes one file. */
    DELETE: handle((owner, path) =>
      path[0] === "files"
        ? first(
            owner,
            "delete from project_files f using projects p where p.owner = $1 and p.app = $2 and f.id = $3 and p.id = f.project_id returning f.id",
            [path[1]]
          )
        : first(owner, "delete from projects where owner = $1 and app = $2 and id = $3 returning id", [path[0]])
    ),
  };
}

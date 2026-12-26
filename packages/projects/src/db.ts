import { Pool } from "pg";

let pool: Pool | undefined;

/** The projects database. For server code only. */
export function db() {
  if (!pool) {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    // Without a listener, the database closing an idle connection would crash the server.
    pool.on("error", (error) => console.error("Projects database connection lost:", error.message));
  }
  return pool;
}

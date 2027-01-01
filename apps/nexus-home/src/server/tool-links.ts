import "server-only";

import type { ToolId } from "@/lib/tools";

function toolUrl(tool: ToolId) {
  const name = `${tool.toUpperCase().replace("-", "_")}_URL`; // e.g. OBO_CODE_URL
  const url = process.env[name];
  if (!url) throw new Error(`${name} env var is required`);
  return url.replace(/\/$/, "");
}

/**
 * Opens a tool: as it was left, on a project, or on a "new" one.
 * A signed-in student goes through the tool's sign-in, which Keycloak answers without asking again.
 */
export function toolLink(tool: ToolId, signedIn: boolean, project?: string) {
  if (!signedIn) return `${toolUrl(tool)}/`;
  return `${toolUrl(tool)}/login?callbackUrl=${encodeURIComponent(project ? `/?project=${project}` : "/")}`;
}

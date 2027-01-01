import { projectRoutes } from "@nexus-tools/projects/route-handler";

export const { GET, POST, PATCH, DELETE } = projectRoutes("obo-lab", ["python", "circuit"]);

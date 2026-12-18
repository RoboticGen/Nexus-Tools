import { authMiddleware } from "@nexus-tools/auth/middleware";

export default authMiddleware;

export const config = {
  matcher: [
    "/((?!_next|api/auth|brand|media|models|pyodide|favicon|icon|apple-icon|android-chrome|site\\.webmanifest|og-image\\.png).*)",
  ],
};

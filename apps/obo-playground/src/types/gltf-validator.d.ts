// The Khronos glTF validator ships JavaScript only; these are the parts the upload check uses.
declare module "gltf-validator" {
  export interface ValidationReport {
    issues: { numErrors: number; numWarnings: number };
  }
  export function validateBytes(
    data: Uint8Array,
    options?: { format?: "glb" | "gltf"; maxIssues?: number; uri?: string },
  ): Promise<ValidationReport>;
}

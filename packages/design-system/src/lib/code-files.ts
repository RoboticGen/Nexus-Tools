import { toast } from "sonner";

/** Saves text or bytes to the user's computer as `filename`. */
export function downloadFile(filename: string, content: BlobPart, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** The editor's Copy button. */
export async function copyCode(code: string) {
  if (!code.trim()) {
    toast.info("No code to copy");
    return;
  }
  try {
    await navigator.clipboard.writeText(code);
    toast.success("Code copied to clipboard");
  } catch {
    toast.error("Couldn't copy. Select the code and copy it by hand.");
  }
}

/** The editor's Export button. */
export function exportCode(code: string, filename = "script.py", message = `Code exported as ${filename}`) {
  if (!code.trim()) {
    toast.info("No code to export");
    return;
  }
  downloadFile(filename, code, "text/x-python");
  toast.success(message);
}

/** Lets the user choose a file. Never settles if they close the picker without one. */
export function pickFile(accept: string): Promise<File> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => input.files?.[0] && resolve(input.files[0]);
    input.click();
  });
}

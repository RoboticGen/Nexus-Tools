import { cn } from "@nexus-tools/design-system/lib/utils";

/** An image for each theme: `src`, and the file of the same name with `-dark` after it. Whichever is hidden is neither announced nor, being lazy, downloaded. */
export function ThemedImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return (
    <>
      <img loading="lazy" src={src} alt={alt} className={cn(className, "dark:hidden")} />
      <img loading="lazy" src={src.replace(/\.(\w+)$/, "-dark.$1")} alt={alt} className={cn(className, "hidden dark:block")} />
    </>
  );
}

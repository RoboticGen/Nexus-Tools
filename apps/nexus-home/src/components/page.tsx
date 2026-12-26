import { ViewTransition } from "react";

/** A page under the header. It fades in as the one before fades out. */
export const Page = ({ children }: { children: React.ReactNode }) => (
  <ViewTransition enter="page" exit="page" default="none">
    <main className="mx-auto w-full scroll-mt-14 max-w-6xl space-y-20 px-4 py-6 sm:space-y-28 sm:px-6 sm:pb-20">{children}</main>
  </ViewTransition>
);

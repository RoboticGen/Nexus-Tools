/** The word of a heading that says what the page is for, in a gold box. */
export const Boxed = ({ children }: { children: string }) => <span className="bg-brand-gold text-brand-navy inline-block -rotate-2 rounded-xl px-3">{children}</span>;

/** The text under the heading. */
export const Lead = ({ children }: { children: React.ReactNode }) => <p className="mt-4 max-w-md leading-relaxed text-white/85 sm:text-lg md:max-lg:max-w-xs">{children}</p>;

/** A key word of that text. */
export const Key = ({ children }: { children: string }) => <strong className="text-brand-gold font-bold">{children}</strong>;

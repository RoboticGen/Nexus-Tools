/** The word of a heading that says what the page is for, in a gold box. */
export const Boxed = ({ children }: { children: string }) => <span className="bg-brand-gold text-brand-navy inline-block -rotate-2 rounded-xl px-3">{children}</span>;

/** A key word of the text under the heading. */
export const Key = ({ children }: { children: string }) => <strong className="text-brand-gold font-bold">{children}</strong>;

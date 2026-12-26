import { cn } from "@nexus-tools/design-system/lib/utils";

const SOCIAL = [
  { icon: "facebook", label: "Facebook", href: "https://facebook.com/RoboticGenInc" },
  { icon: "instagram", label: "Instagram", href: "https://www.instagram.com/roboticgen" },
  { icon: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/company/roboticgen" },
  { icon: "youtube", label: "YouTube", href: "https://youtube.com/@RoboticGen" },
  { icon: "tiktok", label: "TikTok", href: "https://tiktok.com/@roboticgen_inc" },
];

const TITLE = "mb-3 text-base font-bold text-white";
const LINK = "focus-ring rounded-sm transition-colors duration-200 hover:text-white";

/** One of the Bootstrap Icons (MIT) in public/brand/social, in the text's colour. */
const Icon = ({ name }: { name: string }) => (
  <span aria-hidden="true" className="size-5 shrink-0 bg-current mask-contain mask-center mask-no-repeat" style={{ maskImage: `url(/brand/social/${name}.svg)` }} />
);

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-pane text-sm leading-relaxed text-white/80">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap justify-between gap-x-10 gap-y-6">
          <img loading="lazy" src="/brand/nexus-tools-wordmark-dark.svg" alt="Nexus Tools" className="h-8 self-center" />
          <div>
            <h2 className={TITLE}>Contact us</h2>
            <div className="grid gap-x-8 gap-y-3 sm:grid-cols-[auto_auto]">
              <div className="space-y-2">
                <address className="not-italic">
                  No 7 2/1, Sri Mahabodhi Rd
                  <br />
                  Dehiwala-Mount Lavinia 10350, Sri Lanka
                </address>
                <a href="https://wa.me/94767998245" target="_blank" rel="noopener noreferrer" className={cn(LINK, "flex w-fit items-center gap-2")}>
                  <Icon name="whatsapp" />
                  <span className="sr-only">WhatsApp</span>
                  076 799 8245
                </a>
                <a href="mailto:hello@roboticgen.co" className={cn(LINK, "block w-fit")}>
                  hello@roboticgen.co
                </a>
              </div>
              <p>
                <b>Working hours</b>
                <br />
                Weekdays 12:00 PM to 6:00 PM
                <br />
                Saturdays 9:00 AM to 5:00 PM
              </p>
            </div>
          </div>
          <div>
            <h2 className={TITLE}>Follow us</h2>
            <ul className="flex gap-2">
              {SOCIAL.map(({ icon, label, href }) => (
                <li key={icon}>
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="focus-ring flex size-10 items-center justify-center rounded-full bg-white/10 transition-colors duration-200 hover:bg-white/20 hover:text-white">
                    <Icon name={icon} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-1 border-t border-white/15 pt-4 text-xs">
          <p>© {new Date().getFullYear()} RoboticGen (Pvt) Ltd. All rights reserved.</p>
          <a href="https://roboticgen.co" target="_blank" rel="noopener noreferrer" className="focus-ring rounded-sm text-[#a9d6ff] hover:underline">
            roboticgen.co
          </a>
        </div>
      </div>
    </footer>
  );
}

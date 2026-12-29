import Link from "next/link";
import { NavLinks } from "./nav-links";

export function Header() {
  return (
    <header className="on-band bg-band text-band-ink">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
        <Link href="/" className="font-display text-base font-bold sm:text-lg tracking-tight">
          Intern<span className="text-marker">ship</span><span className="max-[359px]:sr-only"> Finder</span>
        </Link>
        <NavLinks />
      </div>
    </header>
  );
}

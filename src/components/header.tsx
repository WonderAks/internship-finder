import Link from "next/link";
import { NavLinks } from "./nav-links";

export function Header() {
  return (
    <header className="on-band bg-band text-band-ink">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="font-display text-lg font-bold tracking-tight">
          Intern<span className="text-marker">ship</span> Finder
        </Link>
        <NavLinks />
      </div>
    </header>
  );
}

"use client";

import { Bookmark, ChartNoAxesColumn, Database } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", Icon: ChartNoAxesColumn },
  { href: "/saved", label: "Saved", Icon: Bookmark },
  { href: "/sources", label: "Sources", Icon: Database },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex sm:gap-1">
      {LINKS.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className="relative flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium max-sm:min-h-13 max-sm:flex-col max-sm:justify-center max-sm:gap-0.5 max-sm:px-1.5 max-sm:text-xs text-band-muted transition-colors hover:text-band-ink aria-[current=page]:text-band-ink"
        >
          <Icon aria-hidden className="size-4" />
          {label}
          {pathname === href && <m.span aria-hidden layoutId="current-page" className="absolute inset-x-3 bottom-1.5 h-0.5 max-sm:inset-x-1.5 max-sm:bottom-0 rounded-full bg-marker" />}
        </Link>
      ))}
    </nav>
  );
}

"use client";

import { Bookmark, Database } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/saved", label: "Saved", Icon: Bookmark },
  { href: "/sources", label: "Sources", Icon: Database },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1">
      {LINKS.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-band-muted transition-colors hover:text-band-ink aria-[current=page]:text-band-ink aria-[current=page]:underline aria-[current=page]:decoration-marker aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8"
        >
          <Icon aria-hidden className="size-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

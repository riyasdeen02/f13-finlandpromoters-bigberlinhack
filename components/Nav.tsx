"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Play Anything" },
  { href: "/instruments", label: "Instruments" },
  { href: "/create", label: "Create" },
  { href: "/learn", label: "Learn" },
];

export function Nav() {
  const path = usePathname();
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 border-b border-line text-sm">
      <nav aria-label="Sections" className="-mb-px flex">
        {TABS.map((tab) => {
          const here = path === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={here ? "page" : undefined}
              className={`border-b-2 px-3 py-4 first:pl-0 ${here ? "border-accent font-medium" : "border-transparent text-mute hover:text-ink"}`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      <span className="hidden py-4 text-mute sm:inline">Drawn by F13 Espresso</span>
    </header>
  );
}

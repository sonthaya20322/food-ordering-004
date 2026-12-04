import Link from "next/link";
import { UtensilsCrossed } from "lucide-react";
import type { ReactNode } from "react";

export function SiteHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b-2 border-enamel/90 bg-paper/95 backdrop-blur-[2px]">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex items-center gap-2 text-roast no-underline">
          <UtensilsCrossed aria-hidden size={22} strokeWidth={2.25} />
          <span className="font-display text-xl font-bold tracking-tight text-ink">ครัวตามสั่ง</span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">{right}</nav>
      </div>
    </header>
  );
}

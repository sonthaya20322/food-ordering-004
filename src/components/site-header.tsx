import Link from "next/link";
import { UtensilsCrossed } from "lucide-react";
import type { ReactNode } from "react";

/** Brand mark: a painted chili tile with the crossed utensils, then the shop name. */
export function BrandMark({ tone = "light" }: { tone?: "light" | "rail" }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-chili text-white">
        <UtensilsCrossed aria-hidden size={19} strokeWidth={2.4} />
      </span>
      <span className={`font-display text-[1.3rem] font-bold tracking-tight ${tone === "rail" ? "text-rail-text" : "text-ink"}`}>
        ครัวตามสั่ง
      </span>
    </span>
  );
}

export function SiteHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-4">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 rounded-[16px] bg-bill px-3 shadow-[var(--shadow-card)] sm:px-4">
        <Link href="/" className="no-underline" aria-label="ครัวตามสั่ง หน้าเมนู">
          <BrandMark />
        </Link>
        <nav className="flex items-center gap-1 text-[0.95rem]">{right}</nav>
      </div>
    </header>
  );
}

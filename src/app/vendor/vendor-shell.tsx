import Link from "next/link";
import { BrandMark } from "@/components/site-header";
import { VendorNav } from "./vendor-nav";

/** Kitchen side: a dark espresso rail that holds cream tickets, readable beside a bright stove. */
export function VendorShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="on-rail flex min-h-dvh min-w-0 flex-1 flex-col bg-rail text-rail-text print:bg-white print:text-ink">
      <header className="sticky top-0 z-30 px-3 pt-3 sm:px-4 print:hidden">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 rounded-[16px] bg-rail-up px-3 shadow-[var(--shadow-float)] sm:px-4">
          <Link href="/vendor" className="no-underline" aria-label="ครัวตามสั่ง หน้าออเดอร์">
            <BrandMark tone="rail" />
          </Link>
          <nav className="flex items-center gap-0.5 text-[0.95rem]" aria-label="เมนูร้าน">
            <VendorNav />
          </nav>
        </div>
      </header>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}

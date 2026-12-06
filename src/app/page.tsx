import Link from "next/link";
import { Store } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { MenuClient } from "./menu-client";

export default function Home() {
  return (
    <>
      <SiteHeader
        right={
          <Link href="/vendor" className="inline-flex h-10 items-center gap-1.5 rounded-[10px] px-3 font-medium text-roast no-underline hover:bg-board">
            <Store aria-hidden size={17} /> สำหรับร้านค้า
          </Link>
        }
      />
      <main className="flex-1">
        <MenuClient />
      </main>
    </>
  );
}

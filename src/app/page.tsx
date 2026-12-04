import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { MenuClient } from "./menu-client";

export default function Home() {
  return (
    <>
      <SiteHeader
        right={
          <Link href="/vendor" className="rounded-[6px] px-3 py-2 text-roast hover:bg-kraft-soft/60">
            สำหรับร้านค้า
          </Link>
        }
      />
      <main className="flex-1">
        <MenuClient />
      </main>
    </>
  );
}

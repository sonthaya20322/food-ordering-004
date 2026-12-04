import { SiteHeader } from "@/components/site-header";
import { VendorNav } from "./vendor-nav";

export function VendorShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="print:hidden">
        <SiteHeader right={<VendorNav />} />
      </div>
      <main className="flex-1">{children}</main>
    </>
  );
}

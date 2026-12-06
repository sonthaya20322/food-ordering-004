import type { Metadata } from "next";
import { VendorShell } from "../vendor-shell";
import { SalesClient } from "./sales-client";

export const metadata: Metadata = { title: "ยอดขาย", robots: { index: false } };

export default function VendorSalesPage() {
  return (
    <VendorShell>
      <SalesClient />
    </VendorShell>
  );
}

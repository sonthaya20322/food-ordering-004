import type { Metadata } from "next";
import { VendorShell } from "../vendor-shell";
import { MenuAdminClient } from "./menu-admin-client";

export const metadata: Metadata = { title: "เมนูหมด", robots: { index: false } };

export default function VendorMenuPage() {
  return (
    <VendorShell>
      <MenuAdminClient />
    </VendorShell>
  );
}

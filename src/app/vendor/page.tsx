import type { Metadata } from "next";
import { BoardClient } from "./board-client";
import { VendorShell } from "./vendor-shell";

export const metadata: Metadata = { title: "ออเดอร์ร้าน", robots: { index: false } };

export default function VendorPage() {
  return (
    <VendorShell>
      <BoardClient />
    </VendorShell>
  );
}

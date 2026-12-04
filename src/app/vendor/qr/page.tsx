import type { Metadata } from "next";
import { VendorShell } from "../vendor-shell";
import { QrClient } from "./qr-client";

export const metadata: Metadata = { title: "โปสเตอร์ QR", robots: { index: false } };

export default function VendorQrPage() {
  return (
    <VendorShell>
      <QrClient />
    </VendorShell>
  );
}

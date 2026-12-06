import type { Metadata } from "next";
import { VendorShell } from "../vendor-shell";
import { QrClient } from "./qr-client";

export const metadata: Metadata = { title: "ป้าย QR แปะโต๊ะ", robots: { index: false } };

export default function VendorQrPage() {
  return (
    <VendorShell>
      <QrClient />
    </VendorShell>
  );
}

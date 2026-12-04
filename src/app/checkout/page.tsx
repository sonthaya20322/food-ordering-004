import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { CheckoutClient } from "./checkout-client";

export const metadata: Metadata = { title: "ตรวจรายการ" };

export default function CheckoutPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <CheckoutClient />
      </main>
    </>
  );
}

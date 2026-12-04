import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { TrackClient } from "./track-client";

export const metadata: Metadata = { title: "ติดตามออเดอร์", robots: { index: false } };

export default function TrackPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <Suspense>
          <TrackClient />
        </Suspense>
      </main>
    </>
  );
}

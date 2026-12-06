import type { Metadata, Viewport } from "next";
import { Anuphan, Bai_Jamjuree } from "next/font/google";
import "./globals.css";

const display = Bai_Jamjuree({ variable: "--font-bai", weight: ["500", "600", "700"], subsets: ["thai", "latin"] });
const body = Anuphan({ variable: "--font-anuphan", subsets: ["thai", "latin"] });

export const metadata: Metadata = {
  title: { default: "ครัวตามสั่ง — สั่งอาหารไม่ต้องต่อคิว", template: "%s · ครัวตามสั่ง" },
  description: "สั่งอาหารตามสั่งจากมือถือ รับเลขคิว และดูสถานะอาหารได้ทันที",
};

export const viewport: Viewport = { themeColor: "#F6EFE2", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

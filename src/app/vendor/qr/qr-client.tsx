"use client";
import { CircleAlert, ExternalLink, Printer, Scissors } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** Addresses a customer's phone cannot reach (this computer or the shop's private network). */
function isLocalOnly(host: string): boolean {
  return (
    host === "localhost" || host.endsWith(".local") || host === "[::1]" ||
    /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/** Four cards per A4 sheet (2 x 2, each 105 x 148 mm). Margin 0 also keeps the browser's date/URL header off the sheet. */
const PRINT_CSS = `
@page { size: A4 portrait; margin: 0; }
@media print {
  html, body { background: #fff !important; }
}
`;

const CARDS = [0, 1, 2, 3] as const;

/** One table card: the same QR for every table, black on white so it prints cheaply and scans from a table top. */
function TableCard({ src, url, testId, imgTestId, className = "" }: {
  src: string; url: string; testId: string; imgTestId?: string; className?: string;
}) {
  return (
    <div data-testid={testId}
      className={`flex flex-col items-center justify-center bg-white px-[8mm] py-[9mm] text-center text-black ${className}`}>
      <p className="font-display text-[15pt] font-semibold leading-tight">ครัวตามสั่ง</p>
      <p className="mt-[1mm] font-display text-[27pt] font-bold leading-[1.15]">สแกนสั่งอาหาร</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- generated data URI, nothing to optimize */}
      <img src={src} alt={`QR ลิงก์เมนู ${url}`} className="mt-[4mm] aspect-square w-[72mm] max-w-full" data-testid={imgTestId} />
      <p className="mt-[4mm] text-[12pt] leading-snug">รอเรียกเลขคิว แล้วมารับที่หน้าร้าน</p>
    </div>
  );
}

export function QrClient() {
  const [qr, setQr] = useState<{ url: string; src: string; localOnly: boolean } | null>(null);

  useEffect(() => {
    const url = `${window.location.origin}/`;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#FFFFFF" } })
      .then((svg) => setQr({ url, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, localOnly: isLocalOnly(window.location.hostname) }))
      .catch(() => setQr(null));
  }, []);

  const usable = qr !== null && !qr.localOnly;

  return (
    <div className="mx-auto w-full max-w-4xl px-3 pb-16 sm:px-4 print:max-w-none print:p-0">
      <style>{PRINT_CSS}</style>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-[1.9rem] font-bold leading-tight text-white sm:text-4xl">ป้าย QR แปะโต๊ะ</h1>
          <p className="mt-1 max-w-[60ch] text-rail-soft">
            ทุกโต๊ะใช้ QR เดียวกัน ลูกค้าสแกนแล้วเปิดเมนูบนมือถือ สั่งได้โดยไม่ต้องต่อแถว พิมพ์ A4 แผ่นเดียวได้ 4 ป้าย ตัดตามเส้นประ
          </p>
        </div>
        {usable && (
          <button type="button" onClick={() => window.print()}
            className="inline-flex h-12 items-center gap-2 rounded-[12px] bg-chili px-5 font-display text-lg font-semibold text-white transition-colors hover:bg-chili-deep">
            <Printer aria-hidden size={19} /> พิมพ์ป้าย QR แปะโต๊ะ
          </button>
        )}
      </div>

      {/* A QR that points at this computer would look fine but open nothing on a customer's phone: show none. */}
      {qr?.localOnly && (
        <section role="alert" className="mt-6 rounded-[20px] bg-bill p-6 text-ink print:hidden" data-testid="qr-local">
          <h2 className="flex items-center gap-2 text-xl font-bold text-chili-deep">
            <CircleAlert aria-hidden size={22} /> ยังสร้าง QR จากที่อยู่นี้ไม่ได้
          </h2>
          <p className="mt-2 max-w-[60ch]">
            ตอนนี้เปิดหน้านี้จาก <span className="num font-semibold">{qr.url}</span> ซึ่งเป็นที่อยู่ในเครื่องนี้ มือถือลูกค้าเปิดไม่ได้ QR ที่ได้จะสแกนแล้วใช้งานไม่ได้
          </p>
          <p className="mt-2 max-w-[60ch]">เปิดหน้านี้จากเว็บจริงของร้านแล้วกดพิมพ์อีกครั้ง QR จะพาลูกค้าไปหน้าเมนูของร้านทันที</p>
        </section>
      )}

      {/* On screen: one card at its printed size, so the shop sees exactly what goes on the table. */}
      {usable && (
        <section className="mt-6 flex flex-col items-center print:hidden" aria-label="ตัวอย่างป้าย QR แปะโต๊ะ">
          <div className="w-full max-w-[105mm] border-2 border-dashed border-kraft">
            <TableCard src={qr.src} url={qr.url} testId="qr-preview" imgTestId="qr-image" className="w-full sm:aspect-[105/148]" />
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-rail-soft">
            <Scissors aria-hidden size={16} /> ขนาดจริง 10.5 x 14.8 ซม. พิมพ์แล้วตัดตามเส้นประ
          </p>
          <p className="num mt-1 break-all text-center text-sm text-rail-soft">{qr.url}</p>
        </section>
      )}

      {usable && (
        <a href={qr.url} target="_blank" rel="noopener" className="mx-auto mt-4 flex w-fit items-center gap-1.5 text-rail-soft print:hidden">
          <ExternalLink aria-hidden size={16} /> เปิดลิงก์ที่ QR พาไป
        </a>
      )}

      {/* Print only: an A4 sheet of four identical cards with dashed cut lines between them. */}
      {usable && (
        <div className="hidden w-[210mm] grid-cols-[105mm_105mm] grid-rows-[148mm_148mm] bg-white print:grid" data-testid="qr-print-sheet">
          {CARDS.map((i) => (
            <TableCard key={i} src={qr.src} url={qr.url} testId="qr-print-card"
              className={`border-dashed border-neutral-500 ${i % 2 === 0 ? "border-r" : ""} ${i < 2 ? "border-b" : ""}`} />
          ))}
        </div>
      )}

      {!qr && <div className="mx-auto mt-6 h-96 max-w-3xl animate-pulse rounded-[24px] bg-rail-up print:hidden" />}
    </div>
  );
}

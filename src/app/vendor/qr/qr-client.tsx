"use client";
import { CircleAlert, Printer } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** Addresses a customer's phone cannot reach (this computer or the shop's private network). */
function isLocalOnly(host: string): boolean {
  return (
    host === "localhost" || host.endsWith(".local") || host === "[::1]" ||
    /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

export function QrClient() {
  const [qr, setQr] = useState<{ url: string; src: string; localOnly: boolean } | null>(null);

  useEffect(() => {
    const url = `${window.location.origin}/`;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#2B1D14", light: "#FFFCF6" } })
      .then((svg) => setQr({ url, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, localOnly: isLocalOnly(window.location.hostname) }))
      .catch(() => setQr(null));
  }, []);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 print:max-w-none print:p-0">
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">โปสเตอร์ QR สั่งอาหาร</h1>
          <p className="mt-1 text-ink-soft">พิมพ์ไปติดที่โต๊ะหรือหน้าร้าน ลูกค้าสแกนแล้วสั่งได้เลยโดยไม่ต้องต่อแถว</p>
        </div>
        <button type="button" onClick={() => window.print()} disabled={!qr}
          className="inline-flex h-11 items-center gap-2 rounded-[6px] bg-roast px-4 font-semibold text-white hover:bg-ink disabled:opacity-60">
          <Printer aria-hidden size={18} /> พิมพ์โปสเตอร์
        </button>
      </div>

      {qr?.localOnly && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-[6px] bg-chili/10 p-3 text-chili-deep print:hidden">
          <CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />
          QR นี้ชี้ไปที่ {qr.url} ซึ่งมือถือลูกค้าเปิดไม่ได้ ให้เปิดหน้านี้จากที่อยู่เว็บจริงของร้านก่อนพิมพ์
        </p>
      )}

      <section className="mx-auto mt-6 max-w-md rounded-[6px] border-2 border-enamel bg-bill px-8 py-10 text-center print:mt-0 print:max-w-none print:border-4 print:py-16"
        aria-label="ตัวอย่างโปสเตอร์">
        <p className="font-display text-4xl font-bold leading-tight text-ink print:text-6xl">สแกนสั่งอาหาร</p>
        <p className="mt-2 text-lg text-ink-soft print:text-2xl">ไม่ต้องต่อแถว รอเรียกเลขคิวที่จอหน้าร้าน</p>
        <div className="mx-auto mt-6 aspect-square w-full max-w-72 print:max-w-[28rem]">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- generated data URI, nothing to optimize
            <img src={qr.src} alt={`QR ลิงก์เมนู ${qr.url}`} className="h-full w-full" data-testid="qr-image" />
          ) : (
            <div className="h-full w-full animate-pulse rounded bg-kraft-soft/60" />
          )}
        </div>
        <ol className="bill-rule mt-6 space-y-1 pt-4 text-left text-ink print:text-xl">
          <li>1. สแกน QR แล้วเลือกเมนู</li>
          <li>2. ใส่ชื่อ กดยืนยัน รับเลขคิว</li>
          <li>3. ดูสถานะบนมือถือ เลขขึ้น &ldquo;พร้อมรับ&rdquo; มารับได้เลย</li>
        </ol>
        {qr && <p className="num mt-4 break-all text-sm text-ink-soft">{qr.url}</p>}
      </section>
    </div>
  );
}

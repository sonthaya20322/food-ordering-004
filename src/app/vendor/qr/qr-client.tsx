"use client";
import { CircleAlert, ExternalLink, Printer } from "lucide-react";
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

  const usable = qr !== null && !qr.localOnly;

  return (
    <div className="mx-auto w-full max-w-4xl px-3 pb-16 sm:px-4 print:max-w-none print:p-0">
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-[1.9rem] font-bold leading-tight text-white sm:text-4xl">โปสเตอร์ QR สั่งอาหาร</h1>
          <p className="mt-1 max-w-[60ch] text-rail-soft">พิมพ์ไปติดที่โต๊ะหรือหน้าร้าน ลูกค้าสแกนแล้วเปิดเมนูบนมือถือ สั่งได้โดยไม่ต้องต่อแถว</p>
        </div>
        {usable && (
          <button type="button" onClick={() => window.print()}
            className="inline-flex h-12 items-center gap-2 rounded-[12px] bg-chili px-5 font-display text-lg font-semibold text-white transition-colors hover:bg-chili-deep">
            <Printer aria-hidden size={19} /> พิมพ์โปสเตอร์
          </button>
        )}
      </div>

      {/* A QR that points at this computer would look fine but open nothing on a customer's phone: show none. */}
      {qr?.localOnly && (
        <section role="alert" className="mt-6 rounded-[20px] bg-bill p-6 text-ink" data-testid="qr-local">
          <h2 className="flex items-center gap-2 text-xl font-bold text-chili-deep">
            <CircleAlert aria-hidden size={22} /> ยังสร้าง QR จากที่อยู่นี้ไม่ได้
          </h2>
          <p className="mt-2 max-w-[60ch]">
            ตอนนี้เปิดหน้านี้จาก <span className="num font-semibold">{qr.url}</span> ซึ่งเป็นที่อยู่ในเครื่องนี้ มือถือลูกค้าเปิดไม่ได้ QR ที่ได้จะสแกนแล้วใช้งานไม่ได้
          </p>
          <p className="mt-2 max-w-[60ch]">เปิดหน้านี้จากเว็บจริงของร้านแล้วกดพิมพ์อีกครั้ง QR จะพาลูกค้าไปหน้าเมนูของร้านทันที</p>
        </section>
      )}

      {usable && (
        <section className="mx-auto mt-6 grid max-w-3xl overflow-hidden rounded-[24px] bg-bill text-ink shadow-[var(--shadow-float)] sm:grid-cols-[1.1fr_1fr] print:mt-0 print:max-w-none print:grid-cols-1 print:rounded-none print:shadow-none"
          aria-label="ตัวอย่างโปสเตอร์">
          <div className="flex flex-col justify-between gap-6 bg-chili p-7 text-white print:p-12">
            <div>
              <p className="font-display text-lg font-semibold text-white/90">ครัวตามสั่ง</p>
              <p className="mt-2 font-display text-[2.75rem] font-bold leading-[1.02] print:text-7xl">สแกน<br />สั่งอาหาร</p>
              <p className="mt-3 text-lg text-white/90 print:text-2xl">ไม่ต้องต่อแถว รอเรียกเลขคิวที่จอหน้าร้าน</p>
            </div>
            <ol className="space-y-2 text-[1.05rem] print:text-xl">
              <li className="flex gap-3"><span className="num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white font-bold text-chili">1</span> สแกน QR แล้วเลือกเมนู</li>
              <li className="flex gap-3"><span className="num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white font-bold text-chili">2</span> ใส่ชื่อ กดยืนยัน รับเลขคิว</li>
              <li className="flex gap-3"><span className="num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white font-bold text-chili">3</span> เลขขึ้น &ldquo;พร้อมรับ&rdquo; มารับได้เลย</li>
            </ol>
          </div>
          <div className="flex flex-col items-center justify-center p-7 print:p-12">
            {/* eslint-disable-next-line @next/next/no-img-element -- generated data URI, nothing to optimize */}
            <img src={qr.src} alt={`QR ลิงก์เมนู ${qr.url}`} className="aspect-square w-full max-w-72 print:max-w-[26rem]" data-testid="qr-image" />
            <p className="num mt-4 break-all text-center text-sm text-ink-soft">{qr.url}</p>
          </div>
        </section>
      )}

      {usable && (
        <a href={qr.url} target="_blank" rel="noopener" className="mx-auto mt-4 flex w-fit items-center gap-1.5 text-rail-soft print:hidden">
          <ExternalLink aria-hidden size={16} /> เปิดลิงก์ที่ QR พาไป
        </a>
      )}

      {!qr && <div className="mx-auto mt-6 h-96 max-w-3xl animate-pulse rounded-[24px] bg-rail-up print:hidden" />}
    </div>
  );
}

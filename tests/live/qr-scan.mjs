// Scan the printed-menu QR the way a phone camera would, then open what it encodes on a phone.
// Usage: node tests/live/qr-scan.mjs https://food-ordering-004.vercel.app
// Needs presentation mode on that site (signs in with the quick-login button). Exit 0 = the QR
// decodes to <site>/ and that address shows the menu on a phone.
import { chromium, devices } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https:\/\//.test(base)) {
  console.error("give the public https address of the site");
  process.exit(2);
}
const browser = await chromium.launch();
let failed = false;
try {
  const shop = await browser.newContext();
  const p = await shop.newPage();
  await p.goto(`${base}/vendor/login`);
  await p.getByRole("button", { name: "เข้าเป็นร้านค้า" }).click();
  await p.waitForURL(/\/vendor$/);
  await p.goto(`${base}/vendor/qr`);
  const png = PNG.sync.read(await p.getByTestId("qr-image").screenshot());
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  console.log("QR decodes to:", code?.data ?? "(nothing)");
  if (code?.data !== `${base}/`) throw new Error("QR does not point at the menu of this site");
  await shop.close();

  const phone = await browser.newContext({ ...devices["Pixel 7"] });
  const q = await phone.newPage();
  const res = await q.goto(code.data);
  const add = q.getByRole("button", { name: /ลงตะกร้า/ });
  await add.first().waitFor({ timeout: 20_000 });
  console.log(`phone: HTTP ${res?.status()} · ${await add.count()} dishes on the menu`);
} catch (e) {
  failed = true;
  console.error("FAIL:", e instanceof Error ? e.message : e);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);

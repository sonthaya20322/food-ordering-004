// Money is integer satang everywhere. Formatting is the only place it becomes baht.

const fmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function formatBaht(satang: number): string {
  return `${fmt.format(satang / 100)} บาท`;
}

export function assertSatang(n: number): number {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`invalid satang amount: ${n}`);
  return n;
}

/**
 * Money utilities using integer paise internally to avoid floating-point drift.
 * 1 INR = 100 paise.
 */

export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees) || rupees < 0) return 0;
  return Math.round(rupees * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function isValidPositivePaise(paise: number): boolean {
  return Number.isInteger(paise) && paise > 0 && paise <= 100_000_000; // up to ₹10,00,000
}

export function formatINR(paise: number): string {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const hasFraction = safePaise % 100 !== 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(safePaise / 100);
}

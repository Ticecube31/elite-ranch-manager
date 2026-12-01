import { clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs))
} 


export const isIframe = window.self !== window.top;

/** Today's date as YYYY-MM-DD in the device's local time zone. toISOString() is UTC, which rolls over to tomorrow during US evenings. */
export function todayLocal() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/**
 * Parse a stored date. Date-only values (YYYY-MM-DD) are read as local midnight;
 * new Date('YYYY-MM-DD') reads them as UTC, which shows one day early in US time zones.
 */
export function parseDate(value) {
  if (typeof value === 'string' && value.length === 10 && value[4] === '-' && value[7] === '-') {
    const [y, m, d] = value.split('-').map(Number);
    if (y && m && d) return new Date(y, m - 1, d);
  }
  return new Date(value);
}

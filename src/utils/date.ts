/**
 * Indian timezone (IST) and relative date parsing utilities.
 */

export function formatISODateLocal(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns today's date in YYYY-MM-DD using Asia/Kolkata timezone.
 */
export function getTodayIST(referenceDate: Date = new Date(), timeZone = 'Asia/Kolkata'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(referenceDate);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export function getTimeInTimezone(referenceDate: Date = new Date(), timeZone = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(referenceDate);
}

export function formatDisplayTime(time24: string): string {
  const [hStr, mStr] = (time24 || '00:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function addDaysToISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function formatDisplayDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const WEEKDAYS_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAYS_HI_ROMAN = ['raviwar', 'somwar', 'mangalwar', 'budhwar', 'guruwar', 'shukrawar', 'shaniwar'];
const WEEKDAYS_HI_DEV = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const WEEKDAYS_KN = ['ಭಾನುವಾರ', 'ಸೋಮವಾರ', 'ಮಂಗಳವಾರ', 'ಬುಧವಾರ', 'ಗುರುವಾರ', 'ಶುಕ್ರವಾರ', 'ಶನಿವಾರ'];

/**
 * Parses relative and weekday expressions into YYYY-MM-DD in IST.
 * Never invents a date when none is present.
 */
export function parseDueDateFromText(input: string, referenceDate: Date = new Date()): string | undefined {
  const t = input.toLowerCase();
  const todayISO = getTodayIST(referenceDate);

  if (/\b(today|aaj)\b|आज|ಇಂದು|ಇವತ್ತು/.test(t)) return todayISO;
  if (/\b(day after tomorrow|parso|parson)\b|परसों|ನಾಡಿದ್ದು/.test(t)) return addDaysToISO(todayISO, 2);
  if (/\b(tomorrow|kal)\b|कल|ನಾಳೆ/.test(t)) return addDaysToISO(todayISO, 1);
  if (/\b(next week|agle hafte|agla hafta)\b|अगले हफ्ते|ಮುಂದಿನ ವಾರ/.test(t)) return addDaysToISO(todayISO, 7);

  let weekdayIdx = WEEKDAYS_EN.findIndex((d) => new RegExp(`\\b${d}\\b`, 'i').test(t));
  if (weekdayIdx < 0) {
    weekdayIdx = WEEKDAYS_HI_ROMAN.findIndex((d) => new RegExp(`\\b${d}\\b`, 'i').test(t));
  }
  if (weekdayIdx < 0) {
    weekdayIdx = WEEKDAYS_HI_DEV.findIndex((d) => t.includes(d));
  }
  if (weekdayIdx < 0) {
    weekdayIdx = WEEKDAYS_KN.findIndex((d) => t.includes(d));
  }

  if (weekdayIdx >= 0) {
    const [y, m, d] = todayISO.split('-').map(Number);
    const currentDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    let diff = (weekdayIdx - currentDay + 7) % 7;
    if (diff === 0) diff = 7; // "coming Friday" when today is Friday -> next Friday
    return addDaysToISO(todayISO, diff);
  }

  return undefined;
}

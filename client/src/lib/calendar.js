// Calendar helpers. The database always stores Gregorian ISO dates
// ("YYYY-MM-DD"); the Ethiopian calendar is only a way of showing and
// picking those dates. Conversion is done by the `kenat` library, using
// plain year/month/day numbers (no JS Date objects), so the browser's
// timezone can never shift a date by one day.
import { toEC, toGC } from "kenat";

export const TIME_ZONE = "Africa/Addis_Ababa";

export const ETHIOPIAN_MONTHS = [
  "Meskerem",
  "Tikimt",
  "Hidar",
  "Tahsas",
  "Tir",
  "Yekatit",
  "Megabit",
  "Miazia",
  "Ginbot",
  "Sene",
  "Hamle",
  "Nehase",
  "Pagume",
];

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n, size = 2) => String(n).padStart(size, "0");

// An Ethiopian year is a leap year when year mod 4 is 3 (e.g. 2015, 2019).
// Pagume then has 6 days instead of 5.
export function isEthiopianLeapYear(year) {
  return ((year % 4) + 4) % 4 === 3;
}

export function ethiopianDaysInMonth(year, month) {
  if (month >= 1 && month <= 12) return 30;
  if (month === 13) return isEthiopianLeapYear(year) ? 6 : 5;
  return 0;
}

export function isValidEthiopianDate(year, month, day) {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= 1 &&
    day >= 1 &&
    day <= ethiopianDaysInMonth(year, month)
  );
}

// Parses "YYYY-MM-DD" into numbers; returns null for anything else or for
// impossible dates such as 2026-02-30.
export function parseIso(iso) {
  const m = ISO.exec(String(iso ?? "").slice(0, 10));
  if (!m) return null;
  const [year, month, day] = m.slice(1).map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  )
    return null;
  return { year, month, day };
}

export function isoToEthiopian(iso) {
  const g = parseIso(iso);
  if (!g) return null;
  const e = toEC(g.year, g.month, g.day);
  return { year: e.year, month: e.month, day: e.day };
}

export function ethiopianToIso(year, month, day) {
  if (!isValidEthiopianDate(year, month, day))
    throw new RangeError(`Invalid Ethiopian date ${year}-${month}-${day}.`);
  const g = toGC(year, month, day);
  return `${pad(g.year, 4)}-${pad(g.month)}-${pad(g.day)}`;
}

// 0 = Sunday … 6 = Saturday, computed in UTC so it is timezone-independent.
export function weekdayOfIso(iso) {
  const g = parseIso(iso);
  return new Date(Date.UTC(g.year, g.month - 1, g.day)).getUTCDay();
}

// Today's Gregorian date as seen in Addis Ababa.
export function todayIso(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// The API returns DATE columns as "YYYY-MM-DD" and TIMESTAMP columns as
// UTC "YYYY-MM-DD HH:MM:SS". Timestamps are moved to the Addis Ababa
// calendar day; plain dates are used as-is.
export function toLocalIsoDate(value) {
  if (!value) return null;
  const s = String(value).trim();
  const ts =
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z)?$/.exec(
      s,
    );
  if (ts) {
    const [y, mo, d, h, mi, sec] = ts.slice(1, 7).map((n) => Number(n || 0));
    return todayIso(new Date(Date.UTC(y, mo - 1, d, h, mi, sec)));
  }
  return parseIso(s) ? s.slice(0, 10) : null;
}

export function formatEthiopian({ year, month, day }) {
  return `${ETHIOPIAN_MONTHS[month - 1]} ${day}, ${year} E.C.`;
}

// Formats a stored date for display in the chosen calendar.
// Gregorian output keeps the app's existing YYYY-MM-DD format.
export function formatDate(value, calendar = "gregorian") {
  const iso = toLocalIsoDate(value);
  if (!iso) return "Not specified";
  if (calendar !== "ethiopian") return iso;
  return formatEthiopian(isoToEthiopian(iso));
}

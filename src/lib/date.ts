export const APP_TIMEZONE = "Asia/Jakarta";

export function nowUtc(): Date {
  return new Date();
}

export function formatJakartaDateTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}:${get("second")} WIB`;
}

export function getJakartaDateSegment(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return `${get("year")}${get("month")}${get("day")}`;
}

export function getJakartaDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Memastikan string YYYY-MM-DD adalah tanggal kalender nyata (menolak 2026-02-31, 2026-13-01, dst.).
 */
export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00.000+07:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  return getJakartaDateString(parsed) === dateStr;
}

export function getJakartaDayRange(dateStr?: string): {
  start: Date;
  end: Date;
  dateKey: string;
} {
  const target =
    dateStr && isValidCalendarDate(dateStr)
      ? dateStr
      : getJakartaDateString();

  return {
    start: new Date(`${target}T00:00:00.000+07:00`),
    end: new Date(`${target}T23:59:59.999+07:00`),
    dateKey: target,
  };
}

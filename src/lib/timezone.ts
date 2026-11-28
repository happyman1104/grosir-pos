export const APP_TIMEZONE = "Asia/Jakarta";

/**
 * Mengembalikan timestamp saat ini dalam UTC untuk penyimpanan database.
 */
export function nowUtc(): Date {
  return new Date();
}

/**
 * Memformat objek Date UTC menjadi string tanggal & waktu zona Asia/Jakarta (WIB).
 */
export function formatJakartaDateTime(date: Date | string): string {
  const parsed = typeof date === "string" ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(parsed);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}:${get("second")} WIB`;
}

/**
 * Menghasilkan komponen tanggal YYYYMMDD dalam zona Asia/Jakarta untuk penomoran struk.
 */
export function getJakartaCompactDate(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";

  return `${year}${month}${day}`;
}

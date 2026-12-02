/** The API speaks UTC; people in the control room read WIB. */
export const TIMEZONE = "Asia/Jakarta";

const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const time = new Intl.DateTimeFormat("id-ID", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", second: "2-digit" });
const hour = new Intl.DateTimeFormat("id-ID", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" });
const dateTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIMEZONE,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("id-ID", { timeZone: TIMEZONE, weekday: "short", day: "numeric", month: "short" });
// en-CA formats as YYYY-MM-DD, the shape the daily endpoints expect.
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });

export const fmtNumber = (n: number) => number.format(n);
export const fmtTime = (iso: string | null | undefined) => (iso ? `${time.format(new Date(iso))} WIB` : "–");
export const fmtHour = (iso: string) => hour.format(new Date(iso));
export const fmtDateTime = (iso: string | null | undefined) => (iso ? `${dateTime.format(new Date(iso))} WIB` : "–");
/** "2026-12-02" (a WIB calendar date) to "Rab, 2 Des". */
export const fmtDay = (date: string) => day.format(new Date(`${date}T12:00:00+07:00`));
/** The WIB day of a UTC instant, e.g. "Rab, 2 Des". */
export const fmtDayOf = (iso: string) => day.format(new Date(iso));
const hour24 = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", hourCycle: "h23" });
/** Hour of day (0-23) in WIB. */
export const wibHourOf = (ms: number) => Number(hour24.format(ms));
/** Today (or `daysAgo` before it) as a WIB calendar date, YYYY-MM-DD. */
export const wibDate = (daysAgo = 0) => isoDay.format(new Date(Date.now() - daysAgo * 86_400_000));

export function fmtDuration(fromIso: string, toIso: string | null): string {
  const seconds = Math.max(0, Math.round(((toIso ? Date.parse(toIso) : Date.now()) - Date.parse(fromIso)) / 1000));
  if (seconds < 60) return `${seconds} detik`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} menit`;
  return `${Math.floor(minutes / 60)} jam ${minutes % 60} menit`;
}

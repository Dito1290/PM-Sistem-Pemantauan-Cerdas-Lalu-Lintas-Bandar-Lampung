/** Number and time formatting for Indonesian readers, always in WIB. */

const TIME_ZONE = "Asia/Jakarta";

const integer = new Intl.NumberFormat("id-ID");
const oneDecimal = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const clock = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dayTime = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const hourMinute = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const shortDay = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, weekday: "short", day: "numeric" });
const longDay = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, weekday: "long", day: "numeric", month: "long" });
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

export const formatInteger = (n: number) => integer.format(n);
export const formatDecimal = (n: number) => oneDecimal.format(n);

/** "14.32.08" */
export const formatClock = (iso: string | Date | number) => clock.format(new Date(iso));
/** "17 Des, 08.38" */
export const formatDayTime = (iso: string | Date) => dayTime.format(new Date(iso));
/** "14.00" */
export const formatHourMinute = (iso: string | Date) => hourMinute.format(new Date(iso));
/** "14.00–15.00" for an hour bucket. */
export const formatHourRange = (iso: string) => {
  const start = new Date(iso);
  return `${hourMinute.format(start)}–${hourMinute.format(new Date(start.getTime() + 36e5))}`;
};

/** A YYYY-MM-DD date read as midnight WIB. */
const wibDate = (day: string) => new Date(`${day}T00:00:00+07:00`);
/** "Sen 27" */
export const formatShortDay = (day: string) => shortDay.format(wibDate(day)).replace(",", "");
/** "Senin, 27 Oktober" */
export const formatLongDay = (day: string) => longDay.format(wibDate(day));

/** "Kamis, 29 Oktober" for an instant. */
export const formatLongDate = (date: Date | number) => longDay.format(new Date(date));

/** Today's date in WIB as YYYY-MM-DD, shifted by `offsetDays`. */
export function wibDay(offsetDays = 0): string {
  return isoDay.format(new Date(Date.now() + offsetDays * 864e5));
}

/** The WIB calendar date (YYYY-MM-DD) of an instant. */
export const wibDateOf = (iso: string | Date) => isoDay.format(new Date(iso));

/** "baru saja", "12 detik lalu", "3 menit lalu" */
export function formatAgo(iso: string | number | null, now = Date.now()): string {
  if (iso === null) return "belum ada data";
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 5) return "baru saja";
  if (seconds < 60) return `${seconds} detik lalu`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} menit lalu`;
  return `${Math.round(minutes / 60)} jam lalu`;
}

import type { Column } from "@/components/charts/ColumnChart";
import type { DailyStat, HourlyStat, VolumeRow } from "@/lib/api";
import { formatDecimal, formatHourMinute, formatHourRange, formatInteger, formatLongDay, formatShortDay, wibDay } from "@/lib/format";
import { lastDayWindow } from "../queries";

/** 24 hour slots ending with the current hour; an hour without a row stays empty. */
export function hourlyColumns(stats: HourlyStat[] | undefined, now = Date.now()): Column[] {
  const byHour = new Map((stats ?? []).map((s) => [new Date(s.hour_bucket).getTime(), s]));
  const start = lastDayWindow(now).from.getTime();
  return Array.from({ length: 24 }, (_, i) => {
    const hour = start + i * 36e5;
    const stat = byHour.get(hour);
    const iso = new Date(hour).toISOString();
    return {
      key: iso,
      label: formatHourMinute(iso),
      value: stat ? stat.avg_vehicle : null,
      detail: stat
        ? [
            `${formatHourRange(iso)} WIB`,
            `Rata-rata ${formatDecimal(stat.avg_vehicle)} kendaraan per frame`,
            `Tertinggi ${formatInteger(stat.max_vehicle)} dalam satu frame`,
            `${formatInteger(stat.total_detections)} frame dibaca`,
          ]
        : [`${formatHourRange(iso)} WIB`, "Tidak ada data"],
    };
  });
}

/** The same 24 slots for one counting line and direction; `rows` holds only that one. */
export function volumeColumns(rows: VolumeRow[], now = Date.now()): Column[] {
  const byHour = new Map(rows.map((r) => [new Date(r.hour_bucket).getTime(), r]));
  const start = lastDayWindow(now).from.getTime();
  return Array.from({ length: 24 }, (_, i) => {
    const hour = start + i * 36e5;
    const row = byHour.get(hour);
    const iso = new Date(hour).toISOString();
    return {
      key: iso,
      label: formatHourMinute(iso),
      value: row ? row.total : null,
      detail: row
        ? [
            `${formatHourRange(iso)} WIB`,
            `${formatInteger(row.total)} kendaraan`,
            `${formatInteger(row.motorcycle)} motor, ${formatInteger(row.car)} mobil`,
            `${formatInteger(row.bus)} bus, ${formatInteger(row.truck)} truk`,
          ]
        : [`${formatHourRange(iso)} WIB`, "Tidak ada kendaraan tercatat"],
    };
  });
}

/** The last seven WIB days, today included. */
export function dailyColumns(stats: DailyStat[] | undefined): Column[] {
  const byDay = new Map((stats ?? []).map((s) => [s.date, s]));
  return Array.from({ length: 7 }, (_, i) => {
    const day = wibDay(i - 6);
    const stat = byDay.get(day);
    return {
      key: day,
      label: formatShortDay(day),
      value: stat ? stat.avg_vehicle : null,
      detail: stat
        ? [
            formatLongDay(day),
            `Rata-rata ${formatDecimal(stat.avg_vehicle)} kendaraan per frame`,
            `Tertinggi ${formatInteger(stat.max_vehicle)} dalam satu frame`,
            `${stat.hours_with_data} jam berisi data`,
          ]
        : [formatLongDay(day), "Tidak ada data"],
    };
  });
}

import { useId, useState } from "react";
import { ColumnChart } from "@/components/charts/ColumnChart";
import type { VolumeRow } from "@/lib/api";
import { formatInteger } from "@/lib/format";
import { Loading, LoadError } from "../components/QueryState";
import { useVolume } from "../queries";
import { volumeColumns } from "./columns";

const TYPES = [
  { key: "motorcycle", label: "Motor" },
  { key: "car", label: "Mobil" },
  { key: "bus", label: "Bus" },
  { key: "truck", label: "Truk" },
  { key: "total", label: "Total" },
] as const;

const DIRECTIONS = ["in", "out"] as const;
/** Display words only; the API keeps "in" / "out". */
const DIRECTION_LABEL = { in: "Masuk", out: "Keluar" } as const;
const sum = (rows: VolumeRow[], key: (typeof TYPES)[number]["key"]) => rows.reduce((n, r) => n + r[key], 0);

/**
 * Vehicles that crossed the counting lines in the last 24 hours. Lines are never
 * added up here: one vehicle can cross two of them (both sides of the roundabout).
 */
export function VolumeSection({ cameraId, now }: { cameraId: number; now: number }) {
  const volume = useVolume(cameraId);
  const ids = useId();
  const [chosen, setChosen] = useState<string | null>(null);

  // Most roads here are one-way: a direction nobody took is left out.
  const series = (volume.data?.lines ?? [])
    .flatMap(({ name }) =>
      DIRECTIONS.map((direction) => {
        const rows = (volume.data?.hourly ?? []).filter((r) => r.line === name && r.direction === direction);
        return { key: `${name}|${direction}`, name, direction, rows, total: sum(rows, "total") };
      }),
    )
    .filter((s) => s.total > 0);
  const busiest = series.reduce<(typeof series)[number] | null>((best, s) => (best && best.total >= s.total ? best : s), null);
  const active = series.find((s) => s.key === chosen) ?? busiest;

  return (
    <section aria-labelledby={`${ids}-title`} className="bg-surface p-5 lg:p-6">
      <h2 id={`${ids}-title`} className="text-lead tracking-[-0.03em]">
        Volume kendaraan 24 jam terakhir
      </h2>
      <p className="mt-1">Kendaraan yang melewati garis hitung. Setiap kendaraan dihitung satu kali per garis.</p>

      <div className="mt-6">
        {volume.isPending ? (
          <Loading>Memuat volume…</Loading>
        ) : volume.isError ? (
          <LoadError error={volume.error} onRetry={() => volume.refetch()} />
        ) : !active ? (
          <p className="py-4">
            {volume.data.lines.length ? "Belum ada kendaraan yang tercatat dalam 24 jam terakhir." : "Kamera ini belum punya garis hitung."}
          </p>
        ) : (
          <>
            <div data-ui className="overflow-x-auto">
              <table className="data-table min-w-[520px]">
                <thead>
                  <tr>
                    <th scope="col">Garis</th>
                    <th scope="col">Arah</th>
                    {TYPES.map((t) => (
                      <th key={t.key} scope="col" className="num">{t.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {series.map((s) => (
                    <tr key={s.key}>
                      <td>{s.name}</td>
                      <td>{DIRECTION_LABEL[s.direction]}</td>
                      {TYPES.map((t) => (
                        <td key={t.key} className={t.key === "total" ? "num font-medium" : "num"}>{formatInteger(sum(s.rows, t.key))}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-8 max-w-[320px]">
              <label htmlFor={`${ids}-line`} className="mb-2 block font-medium">
                Grafik per jam untuk
              </label>
              <select id={`${ids}-line`} className="field-input bg-ground" value={active.key} onChange={(e) => setChosen(e.target.value)}>
                {series.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.name}, {DIRECTION_LABEL[s.direction]}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-6">
              <ColumnChart
                key={active.key}
                columns={volumeColumns(active.rows, now)}
                ariaLabel={`Kendaraan per jam, ${active.name} arah ${DIRECTION_LABEL[active.direction].toLowerCase()}, 24 jam terakhir`}
                formatValue={formatInteger}
                tickEvery={2}
                height={300}
              />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

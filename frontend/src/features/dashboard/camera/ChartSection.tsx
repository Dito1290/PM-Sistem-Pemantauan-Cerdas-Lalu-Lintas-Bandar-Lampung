import { useId, useState } from "react";
import { ColumnChart, type Column } from "@/components/charts/ColumnChart";
import { formatDecimal, formatInteger } from "@/lib/format";
import { Loading, LoadError } from "../components/QueryState";

type ChartSectionProps = {
  title: string;
  description: string;
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  columns: Column[];
  tickEvery: number;
  height?: number;
};

/** A titled chart with its table view, for readers who cannot use the hover. */
export function ChartSection({ title, description, query, columns, tickEvery, height }: ChartSectionProps) {
  const [asTable, setAsTable] = useState(false);
  const titleId = useId();
  const hasData = columns.some((c) => c.value !== null);

  return (
    <section aria-labelledby={titleId} className="h-full bg-surface p-5 lg:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id={titleId} className="text-lead tracking-[-0.03em]">
            {title}
          </h2>
          <p className="mt-1">{description}</p>
        </div>
        {hasData ? (
          <button type="button" className="btn-text" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
            {asTable ? "Tampilkan grafik" : "Tampilkan tabel"}
          </button>
        ) : null}
      </div>

      <div className="mt-6">
        {query.isPending ? (
          <Loading>Memuat statistik…</Loading>
        ) : query.isError ? (
          <LoadError error={query.error} onRetry={() => query.refetch()} />
        ) : !hasData ? (
          <p className="py-6">Belum ada statistik untuk rentang ini. Statistik per jam dihitung tiap jam pada menit ke-5.</p>
        ) : asTable ? (
          <div data-ui className="max-h-[320px] overflow-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Waktu</th>
                  <th scope="col" className="num">Rata-rata per frame</th>
                </tr>
              </thead>
              <tbody>
                {columns.map((column) => (
                  <tr key={column.key}>
                    <td>{column.detail[0]}</td>
                    <td className="num">{column.value === null ? "Tidak ada data" : formatDecimal(column.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ColumnChart columns={columns} ariaLabel={`${title}. ${description}`} formatValue={formatDecimal} formatTick={formatInteger} tickEvery={tickEvery} height={height} />
        )}
      </div>
    </section>
  );
}

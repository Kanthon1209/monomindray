import type { CollectorProgressItem } from "@/features/surveys/progress/api";
import type { ProgressExportReport } from "@/features/surveys/progress/survey-progress-export";
import { progressHeaders, progressMetrics, progressStatusColors } from "@/features/surveys/progress/survey-progress-layout";

function Rate({ value, overall = false }: { value: number; overall?: boolean }) {
  const label = `${(value * 100).toFixed(1)}%`;
  return (
    <div className={overall ? "space-y-3" : "flex items-center gap-1 text-[#c4161c]"}>
      <strong className={overall ? "text-2xl @3xl/survey:text-4xl" : "order-last w-12 text-right text-xs"}>{label}</strong>
      <div className={`h-2 min-w-10 flex-1 overflow-hidden rounded-full ${overall ? "bg-white/35" : "bg-[#dee6ee]"}`}>
        <div className="h-full rounded-full bg-current" style={{ width: label }} />
      </div>
    </div>
  );
}

function Status({ value }: { value: string }) {
  if (!value || value === "—") return "—";
  const color = progressStatusColors[value] || "#55677e";
  return (
    <span className="inline-block whitespace-nowrap rounded-full px-3 py-1 font-semibold"
      style={{ color, backgroundColor: color + "14" }}>
      {value}
    </span>
  );
}

function ReportTable({ summary = false, count, children }: {
  summary?: boolean;
  count: number;
  children: React.ReactNode;
}) {
  const title = summary ? "采集员汇总" : "任务明细";
  return (
    <section>
      <h3 className="mb-3 flex items-center gap-3 text-lg font-bold">
        <span className="text-[#c4161c]">{summary ? "01" : "02"}</span>
        {title}
        <span className="ml-auto text-xs font-normal text-[#55677e]">
          {count} {summary ? "位采集员" : "条记录"}
        </span>
      </h3>
      {summary && <p className="mb-2 text-xs font-normal text-[#55677e]">各方式显示已达成 / 目标。点击姓名查看客户明细。</p>}
      <div className="overflow-x-auto rounded-md">
        <table aria-label={title} className={`w-full text-center [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-3 [&_tr]:border-b [&_tr]:border-[#e3e9ef] ${summary
          ? "min-w-[570px] [&_td]:px-1.5! [&_th]:px-1.5! [&_th]:text-xs [&_tr>:first-child]:text-left"
          : "min-w-[1050px] [&_tr>:nth-child(n+2):nth-child(-n+5)]:text-left"}`}>
          <thead className="whitespace-nowrap bg-[#fdf2f2] text-[#55677e]">
            <tr>{progressHeaders(summary).map((label) => <th key={label} scope="col">{label}</th>)}</tr>
          </thead>
          <tbody className="[overflow-wrap:anywhere] [&>tr:nth-child(even)]:bg-[#f8fafc]">{children}</tbody>
        </table>
      </div>
    </section>
  );
}

export function ProgressReport({ report, items, onOpen }: {
  report: ProgressExportReport;
  items: CollectorProgressItem[];
  onOpen: (item: CollectorProgressItem) => void;
}) {
  const { total, people, detail } = report;
  return (
    <article className="min-w-0 space-y-5 rounded-xl border bg-white p-3 text-sm text-[#18263b] tabular-nums @3xl/survey:p-5">
      <header className="flex flex-wrap items-end justify-between gap-2 border-l-4 border-[#c4161c] pl-4">
        <div>
          <p className="font-bold text-[#c4161c]">迈瑞客户信息平台　/　问卷发放</p>
          <h2 className="mt-1 text-2xl font-bold">任务达成进展</h2>
        </div>
        <span className="text-[#55677e]">{report.exportedAt}　北京时间</span>
      </header>
      <div className="grid grid-cols-2 rounded-xl bg-[#fdf2f2] @xl/survey:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div className="col-span-2 space-y-1 rounded-xl bg-linear-to-br from-[#c4161c] to-[#9f1239] p-3 @3xl/survey:p-5 text-white @xl/survey:col-span-1">
          <p className="text-[#d6e2ee]">整体达成率</p>
          <Rate value={total.rate} overall />
        </div>
        {progressMetrics(report).map(([label, value, sub], i) => (
          <div key={label} className="my-4 space-y-2 px-3 text-[#55677e] even:border-l-0 odd:border-l odd:border-[#f3c4c6] @3xl/survey:px-5 @3xl/survey:[&:nth-child(n+3)]:border-l @3xl/survey:[&:nth-child(n+3)]:border-[#f3c4c6]">
            <p>{label}</p>
            <strong className={`text-3xl ${i === 2 ? "text-[#c4161c]" : "text-[#18263b]"}`}>{value}</strong>
            <p className="whitespace-pre-wrap text-xs">{sub}</p>
          </div>
        ))}
      </div>
      <ReportTable summary count={people.length}>
        {[...people, total].map((row, i) => (
          <tr key={items[i]?.userId ?? "total"} className={row === total ? "!bg-[#fdf2f2] font-bold" : ""}>
            <th scope="row">
              {row === total ? row.name : (
                <button className="inline-flex cursor-pointer items-center gap-1 text-sm text-[#9f1239] hover:underline" aria-haspopup="dialog"
                  title={row.email} onClick={() => onOpen(items[i])}>{row.name}<span aria-hidden>↗</span></button>
              )}
            </th>
            {row.ratios.map((ratio, index) => <td key={index} className="whitespace-nowrap">{ratio}</td>)}
            <td>{row.pending}</td><td>{row.approved}</td><td>{row.rejected}</td><td>{row.inProgress}</td>
            <td><Rate value={row.rate} /></td>
          </tr>
        ))}
      </ReportTable>
      {detail.length > 0 && (
        <ReportTable count={detail.length}>
          {detail.map((row, i) => (
            <tr key={i}>
              <td>{i + 1}</td><td className="font-bold">{row.collector}</td>
              <td>{row.campaign}</td><td className="text-[#55677e]">{row.template || "—"}</td>
              <td>{row.hospital || "—"}</td><td><Status value={row.progress} /></td>
              <td>{row.submittedAt || "—"}</td><td><Status value={row.review} /></td>
              <td>{row.reviewedAt || "—"}</td>
            </tr>
          ))}
        </ReportTable>
      )}
    </article>
  );
}

import { useLayoutEffect, useRef, useState } from "react";
import { dayLabel, weekdayNames, type submissionActivity } from "./submission-activity";

const levels = [
  [0, "bg-[#ebedf0] dark:bg-[#293039]", "0 份"],
  [1, "bg-[#9be9a8] dark:bg-[#0e4429]", "1–2 份"],
  [3, "bg-[#40c463] dark:bg-[#006d32]", "3–5 份"],
  [6, "bg-[#30a14e] dark:bg-[#26a641]", "6–10 份"],
  [11, "bg-[#216e39] dark:bg-[#39d353]", "11 份及以上"],
] as const;

type Props = {
  activity: ReturnType<typeof submissionActivity>;
  today: string;
  selected: string;
  onSelect: (day: string) => void;
};

export function SubmissionHeatmap({ activity, today, selected, onSelect }: Props) {
  const { range: { days, weeks }, byDay } = activity;
  const viewport = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string }>();
  const last = days.findLast((d) => d.day <= today) ?? days[0];
  const firstDay = days[0].day;
  const active = selected || last.day;

  useLayoutEffect(() => {
    const el = viewport.current;
    const latest = el?.querySelector<HTMLButtonElement>('button[tabindex="0"]');
    if (el && latest) el.scrollLeft = latest.offsetLeft + latest.offsetWidth + 4 - el.clientWidth;
  }, [last.day, firstDay]);

  function preview(button: HTMLButtonElement, text: string) {
    const area = viewport.current!.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    const x = Math.max(90, Math.min(area.width - 90, rect.left - area.left + rect.width / 2));
    setTip({ text, x, y: rect.top - area.top - 6 });
  }

  return (
    <>
      <div className="relative" onMouseLeave={() => setTip(undefined)}>
        <div ref={viewport} className="relative scroll-pl-9 overflow-x-auto" onScroll={() => setTip(undefined)}>
          <div className="grid min-w-[1250px] gap-[3px] p-1 text-[11px] leading-none text-muted-foreground @xl/survey:min-w-[560px] @xl/survey:gap-0.5 @3xl/survey:gap-[3px]"
            style={{ gridTemplateColumns: `1.75rem repeat(${weeks}, minmax(0, 1fr))` }}>
            <div className="sticky left-0 z-10 col-start-1 row-[1/9] grid grid-rows-subgrid bg-card">
              {weekdayNames.map((name, i) => i % 2 === 0 && (
                <span key={name} className="flex items-center" style={{ gridRow: i + 2 }}>周{name}</span>
              ))}
            </div>
            {days.map(({ day, month, week }) => month && (
              <span key={day} className="pb-1 whitespace-nowrap" style={{
                gridRow: 1, gridColumn: `${Math.min(week, weeks - 3) + 2} / span 3`,
                textAlign: week > weeks - 3 ? "right" : "left",
              }}>{month}月</span>
            ))}
            {days.map(({ day, week, weekday }, i) => {
              const count = byDay.get(day)?.count ?? 0;
              const label = `${dayLabel(day)} · ${count} 份答卷`;
              const shade = levels.findLast(([min]) => min <= count)![1];
              return (
                <button key={day} type="button" disabled={day > today} tabIndex={day === active ? 0 : -1}
                  aria-label={`${day.slice(0, 4)}年${label}`} aria-pressed={day === selected}
                  style={{ gridRow: weekday + 2, gridColumn: week + 2 }}
                  className={`aspect-square w-full max-w-5 cursor-pointer rounded-[3px] border border-black/5 hover:outline-2 hover:outline-foreground/60 focus-visible:outline-2 focus-visible:outline-foreground disabled:invisible aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-1 aria-pressed:ring-offset-card ${shade}`}
                  onMouseEnter={(e) => preview(e.currentTarget, label)}
                  onFocus={(e) => preview(e.currentTarget, label)}
                  onBlur={() => setTip(undefined)}
                  onKeyDown={(e) => {
                    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
                    if (!step) return;
                    e.preventDefault();
                    viewport.current?.querySelectorAll("button")[i + step]?.focus();
                  }}
                  onClick={() => { setTip(undefined); onSelect(day === selected ? "" : day); }} />
              );
            })}
          </div>
        </div>
        {tip && <div aria-hidden className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-md bg-foreground px-2.5 py-1.5 text-xs whitespace-nowrap text-background shadow-md"
          style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>北京时间 · 每份答卷按最后提交时间统计</span>
        <div className="ml-auto flex items-center gap-1" aria-label="每日提交份数">
          少
          {levels.map(([min, shade, label]) => (
            <span key={min} role="img" aria-label={label} title={label} className={`size-3 rounded-[3px] border border-black/5 ${shade}`} />
          ))}
          多
        </div>
      </div>
    </>
  );
}

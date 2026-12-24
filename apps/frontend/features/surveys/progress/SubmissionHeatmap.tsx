import { useLayoutEffect, useRef, useState } from "react";
import { activitySummary, dayLabel, weekdayNames, type submissionActivity } from "./submission-activity";

const levels = [
  [0, "bg-[#eff2f5] dark:bg-[#293039]", "0"],
  [1, "bg-[#aceebb] dark:bg-[#0e4429]", "1–2"],
  [3, "bg-[#4ac26b] dark:bg-[#006d32]", "3–5"],
  [6, "bg-[#2da44e] dark:bg-[#26a641]", "6–10"],
  [11, "bg-[#116329] dark:bg-[#39d353]", "11+"],
] as const;

type Props = {
  activity: ReturnType<typeof submissionActivity>;
  today: string;
  selected: string;
  onSelect: (day: string) => void;
};

export function SubmissionHeatmap({ activity, today, selected, onSelect }: Props) {
  const { range: { days, weeks }, byDay, mode, unit } = activity;
  const viewport = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string }>();
  const last = days.findLast((d) => d.day <= today) ?? days[0];
  const firstDay = days[0].day;
  const active = selected || last.day;

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const revealDate = () => {
      const activeDay = el.querySelector<HTMLButtonElement>('button[tabindex="0"]');
      if (activeDay) el.scrollLeft = activeDay.offsetLeft + activeDay.offsetWidth + 3 - el.clientWidth;
    };
    revealDate();
    const observer = new ResizeObserver(revealDate);
    observer.observe(el);
    return () => observer.disconnect();
  }, [last.day, firstDay]);

  function preview(button: HTMLButtonElement, text: string) {
    const area = viewport.current!.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    const half = Math.min(area.width / 2, 165);
    const x = Math.max(half, Math.min(area.width - half, rect.left - area.left + rect.width / 2));
    setTip({ text, x, y: rect.top - area.top - 6 });
  }

  return (
    <>
      <div className="relative" onMouseLeave={() => setTip(undefined)}>
        <div ref={viewport} className="relative scroll-pl-9 overflow-x-auto [scrollbar-width:thin]! [&::-webkit-scrollbar]:block! [&::-webkit-scrollbar]:h-2!" onScroll={() => setTip(undefined)}>
          <div className="mx-auto grid w-max gap-[3px] p-[3px] text-xs leading-[10px]"
            style={{ gridTemplateColumns: `28px repeat(${weeks}, 10px)`, gridTemplateRows: "16px repeat(7, 10px)" }}>
            <div className="sticky left-0 z-10 col-start-1 row-[1/9] grid grid-rows-subgrid bg-card shadow-[2px_0_var(--card)]">
              {weekdayNames.map((name, i) => i % 2 === 1 && (
                <span key={name} className="flex items-center" style={{ gridRow: i + 2 }}>周{name}</span>
              ))}
            </div>
            {days.map(({ day, month, week }) => month && (
              <span key={day} className="whitespace-nowrap leading-4" style={{
                gridRow: 1, gridColumn: `${Math.min(week, weeks - 3) + 2} / span 3`,
                textAlign: week > weeks - 3 ? "right" : "left",
              }}>{month}月</span>
            ))}
            {days.map(({ day, week, weekday }, i) => {
              const entry = byDay.get(day) ?? { count: 0, reviewCount: 0, devices: { added: 0, missing: 0 } };
              const count = entry.count + entry.reviewCount;
              const label = `${dayLabel(day)} · ${activitySummary(entry, mode)}`;
              const shade = levels.findLast(([min]) => min <= count)![1];
              return (
                <button key={day} type="button" disabled={day > today} tabIndex={day === active ? 0 : -1}
                  aria-label={`${day.slice(0, 4)}年${label}`} aria-pressed={day === selected}
                  style={{ gridRow: weekday + 2, gridColumn: week + 2 }}
                  className={`size-[10px] cursor-pointer rounded-[2px] border border-black/5 hover:outline-2 hover:outline-foreground/60 focus-visible:outline-2 focus-visible:outline-foreground disabled:invisible aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-1 aria-pressed:ring-offset-card ${shade}`}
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
        {tip && <div aria-hidden className="pointer-events-none absolute z-20 w-max max-w-full -translate-x-1/2 -translate-y-full rounded-md bg-foreground px-2.5 py-1.5 text-center text-xs text-balance text-background shadow-md"
          style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
      </div>
      <div className="mx-auto flex max-w-[723px] flex-wrap items-center justify-between gap-1 px-1 pt-1 text-xs leading-[18px] text-[#59636e] dark:text-muted-foreground">
        <span>北京时间 · {mode === "all" ? "按最后提交和每次审核统计" : mode === "review" ? "按审核时间统计" : "按最后提交时间统计"}</span>
        <div className="ml-auto flex items-center gap-[3px]" aria-label={`每日${activity.label}量`}>
          少
          {levels.map(([min, shade, label]) => (
            <span key={min} role="img" aria-label={label + unit} title={label + unit} className={`size-[10px] rounded-[2px] border border-black/5 ${shade}`} />
          ))}
          多
        </div>
      </div>
    </>
  );
}

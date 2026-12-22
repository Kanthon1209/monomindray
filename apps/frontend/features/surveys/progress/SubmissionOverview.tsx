import { CalendarDays, TrendingUp, Users } from "lucide-react";
import { type submissionActivity, dayLabel } from "./submission-activity";

type Props = {
  activity: ReturnType<typeof submissionActivity>;
  onSelect: (day: string) => void;
};

// Place the four six-hour intervals clockwise, starting at midnight.
const axes = [
  { label: "0–6 时", dx: 0, dy: -1, x: 140, y: 13 },
  { label: "6–12 时", dx: 1, dy: 0, x: 245, y: 88 },
  { label: "12–18 时", dx: 0, dy: 1, x: 140, y: 164 },
  { label: "18–24 时", dx: -1, dy: 0, x: 35, y: 88 },
];

export function SubmissionOverview({ activity, onSelect }: Props) {
  const { people, days, periods, label, unit } = activity;
  const count = activity.count + activity.reviewCount;
  if (!count) return null;
  const peak = days.reduce((best, entry) => entry.count + entry.reviewCount > best.count + best.reviewCount ? entry : best);
  const points = axes.map(({ dx, dy, ...axis }, i) => {
    const fraction = periods[i] / count;
    return { ...axis, px: 140 + 64 * dx * fraction, py: 92 + 52 * dy * fraction, share: Math.round(fraction * 100) };
  });
  return (
    <div className="grid items-center border-t border-[#d1d9e0] px-4 py-5 @lg/log:grid-cols-2 @lg/log:py-6 dark:border-border">
      <div className="space-y-3 text-sm text-[#59636e] @lg/log:pr-4 dark:text-muted-foreground">
        <h3 className="font-medium text-foreground">{label}概览</h3>
        <p className="flex items-center gap-2"><Users className="size-4" />涉及 {people} 位采集员</p>
        <p className="flex items-center gap-2"><CalendarDays className="size-4" />{days.length} 天有{label}</p>
        <p className="flex items-center gap-2">
          <TrendingUp className="size-4" />
          <button className="text-left text-[#0969da] hover:underline dark:text-blue-400" type="button"
            onClick={() => onSelect(peak.day)}>
            {dayLabel(peak.day)} · 单日最高 {peak.count + peak.reviewCount} {unit}
          </button>
        </p>
      </div>
      <div className="mt-4 border-t border-[#d1d9e0] pt-3 @lg/log:mt-0 @lg/log:border-t-0 @lg/log:border-l @lg/log:pt-0 dark:border-border">
        <svg className="mx-auto block h-auto w-full max-w-[280px] text-xs text-[#59636e] dark:text-muted-foreground"
          viewBox="0 0 280 184" role="img" aria-label={`${label}时段分布，${points.map((p) => `${p.label} ${p.share}%`).join("，")}`}>
          <g className="text-[#1a7f37] dark:text-[#3fb950]" stroke="currentColor" strokeWidth="2">
            <path d="M76 92H204M140 40V144" />
            <polygon points={points.map((p) => `${p.px},${p.py}`).join(" ")} fill="currentColor" fillOpacity=".22" strokeWidth="1" />
            {points.map((p) => <circle key={p.label} cx={p.px} cy={p.py} r="3.5" className="fill-card" />)}
          </g>
          {points.map(({ label, share, x, y }, i) => (
            <text key={label} x={x} y={y} fill="currentColor" textAnchor="middle">
              <title>{label} · {periods[i]} {unit}</title>
              <tspan fontWeight="600">{share}%</tspan>
              <tspan x={x} dy="15">{label}</tspan>
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}

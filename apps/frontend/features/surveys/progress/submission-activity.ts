import type { CollectorProgressDetail } from "./api";
import { formatShanghaiDateTime } from "@/lib/datetime";

// Calendar arithmetic uses UTC midnight for a Shanghai calendar date, never local browser time.
const DAY = 86_400_000;
export const weekdayNames = ["日", "一", "二", "三", "四", "五", "六"];

function dateKey(local: string) {
  return local.slice(0, 10).replaceAll("/", "-");
}

export function shanghaiDay(timestamp: string) {
  return dateKey(formatShanghaiDateTime(timestamp));
}

export function dayLabel(day: string) {
  const date = new Date(day);
  return `${date.getUTCMonth() + 1}月${date.getUTCDate()}日 周${weekdayNames[date.getUTCDay()]}`;
}

export function calendar(today: string, year: string) {
  const start = year ? Date.parse(`${year}-01-01`) : Date.parse(today) - 364 * DAY;
  const end = year ? Date.parse(`${year}-12-31`) : Date.parse(today);
  const offset = new Date(start).getUTCDay();
  const days = Array.from({ length: (end - start) / DAY + 1 }, (_, i) => {
    const date = new Date(start + i * DAY);
    return {
      day: date.toISOString().slice(0, 10),
      week: Math.floor((i + offset) / 7),
      weekday: (i + offset) % 7,
      month: date.getUTCDate() === 1 ? date.getUTCMonth() + 1 : null,
    };
  });
  return { days, weeks: days[days.length - 1].week + 1 };
}

export type ActivityDay = {
  day: string;
  count: number;
  approved: number;
  pending: number;
  rejected: number;
  people: Map<string, CollectorProgressDetail[]>;
};

export function submissionActivity(details: CollectorProgressDetail[], today: string, year: string) {
  const range = calendar(today, year);
  const byDay = new Map<string, ActivityDay>();
  const people = new Set<string>();
  const years = new Set([today.slice(0, 4), year].filter(Boolean));
  const periods = [0, 0, 0, 0];
  let count = 0;
  for (const row of details) {
    if (!row.submittedAt || !Number.isFinite(Date.parse(row.submittedAt))) continue;
    const local = formatShanghaiDateTime(row.submittedAt);
    const day = dateKey(local);
    if (day > today) continue;
    years.add(day.slice(0, 4));
    if (day < range.days[0].day || day > range.days[range.days.length - 1].day) continue;
    const entry = byDay.get(day) ?? { day, count: 0, approved: 0, pending: 0, rejected: 0, people: new Map<string, CollectorProgressDetail[]>() };
    entry.count++;
    if (row.reviewStatus === "已通过") entry.approved++;
    if (row.reviewStatus === "待审核") entry.pending++;
    if (row.reviewStatus === "已驳回") entry.rejected++;
    const records = entry.people.get(row.userId) ?? [];
    records.push(row);
    entry.people.set(row.userId, records);
    byDay.set(day, entry);
    periods[Math.floor(Number(local.slice(11, 13)) / 6)]++;
    people.add(row.userId);
    count++;
  }
  const days = [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day));
  const months = new Map<string, number>();
  for (const { day, count } of days) {
    const month = day.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + count);
  }
  return { range, byDay, days, months, count, periods, people: people.size, years: [...years].sort().reverse() };
}

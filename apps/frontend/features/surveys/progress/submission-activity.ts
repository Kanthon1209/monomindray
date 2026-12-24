import type { CollectorProgressDetail } from "./api";
import type { Schema } from "@/lib/api";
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

export const activityLabels = { all: "全部", submission: "提交", review: "审核" };
export type ActivityMode = keyof typeof activityLabels;
export type ReviewEvent = Schema["SurveyReviewEvent"];
export type ReviewRecord = ReviewEvent & { detail: CollectorProgressDetail };
export type DeviceTotals = { added: number; missing: number };
type Totals = { count: number; reviewCount: number; devices: DeviceTotals };

function addDevices(devices: DeviceTotals, row: CollectorProgressDetail) {
  if (row.addedDeviceCount == null) devices.missing++;
  else devices.added += row.addedDeviceCount;
  return devices;
}

export function deviceTotals(records: CollectorProgressDetail[]): DeviceTotals {
  return records.reduce(addDevices, { added: 0, missing: 0 });
}

export function deviceLabel({ added, missing }: DeviceTotals, count: number) {
  if (missing === count) return "设备 —";
  return `设备 +${added}${missing ? "*" : ""}`;
}

export function activitySummary({ count, reviewCount, devices }: Totals, mode: ActivityMode) {
  if (mode === "review") return `审核 ${reviewCount} 次`;
  const additions = count ? ` · ${deviceLabel(devices, count)}` : "";
  if (mode === "submission") return `提交 ${count} 份答卷${additions}`;
  return `提交 ${count} 份${additions} · 审核 ${reviewCount} 次`;
}

export type ActivityDay = Totals & {
  day: string;
  reviews: ReviewRecord[];
  approved: number;
  pending: number;
  rejected: number;
  people: Map<string, CollectorProgressDetail[]>;
};

export function submissionActivity(details: CollectorProgressDetail[], today: string, year: string, events: ReviewEvent[], mode: ActivityMode) {
  const range = calendar(today, year);
  const byDay = new Map<string, ActivityDay>();
  const people = new Set<string>();
  const years = new Set([today.slice(0, 4), year].filter(Boolean));
  const periods = [0, 0, 0, 0];
  function entryFor(timestamp: string | undefined, include: boolean) {
    if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return;
    const local = formatShanghaiDateTime(timestamp);
    const day = dateKey(local);
    if (day > today) return;
    years.add(day.slice(0, 4));
    if (!include || day < range.days[0].day || day > range.days[range.days.length - 1].day) return;
    const entry: ActivityDay = byDay.get(day) ?? {
      day, count: 0, reviewCount: 0, devices: { added: 0, missing: 0 }, reviews: [], approved: 0, pending: 0, rejected: 0, people: new Map(),
    };
    byDay.set(day, entry);
    periods[Math.floor(Number(local.slice(11, 13)) / 6)]++;
    return entry;
  }

  let count = 0, reviewCount = 0;
  const assignments = new Map<string, CollectorProgressDetail>();
  for (const row of details) {
    assignments.set(row.assignmentId, row);
    const entry = entryFor(row.submittedAt, mode !== "review");
    if (!entry) continue;
    entry.count++;
    addDevices(entry.devices, row);
    if (row.reviewStatus === "已通过") entry.approved++;
    if (row.reviewStatus === "待审核") entry.pending++;
    if (row.reviewStatus === "已驳回") entry.rejected++;
    const records = entry.people.get(row.userId) ?? [];
    records.push(row);
    entry.people.set(row.userId, records);
    people.add(row.userId);
    count++;
  }
  // The progress filters have already narrowed the visible assignments.
  for (const event of events) {
    const detail = assignments.get(String(event.assignmentId));
    if (!detail) continue;
    const entry = entryFor(event.occurredAt, mode !== "submission");
    if (!entry) continue;
    entry.reviews.push({ ...event, detail });
    entry.reviewCount++;
    reviewCount++;
    people.add(detail.userId);
  }
  const days = [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day));
  const months = new Map<string, Totals>();
  const devices = { added: 0, missing: 0 };
  for (const entry of days) {
    const { day, count, reviewCount } = entry;
    devices.added += entry.devices.added;
    devices.missing += entry.devices.missing;
    const month = day.slice(0, 7);
    const totals = months.get(month) ?? { count: 0, reviewCount: 0, devices: { added: 0, missing: 0 } };
    totals.devices.added += entry.devices.added;
    totals.devices.missing += entry.devices.missing;
    totals.count += count;
    totals.reviewCount += reviewCount;
    months.set(month, totals);
  }
  const label = mode === "all" ? "动态" : activityLabels[mode];
  const unit = mode === "all" ? "条" : mode === "review" ? "次" : "份";
  return { mode, label, unit, range, byDay, days, months, count, reviewCount, devices, periods, people: people.size, years: [...years].sort().reverse() };
}

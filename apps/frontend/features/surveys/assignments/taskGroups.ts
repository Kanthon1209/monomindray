import type { SurveyAssignment } from "./api";

export function canFill(item: SurveyAssignment) {
  return item.campaignStatus !== "closed" &&
    ["todo", "in_progress", "rejected"].includes(item.status);
}

export type TaskGroup = {
  task: SurveyAssignment;
  blank?: SurveyAssignment;
  pending: SurveyAssignment[];
  history: SurveyAssignment[];
};

export function groupTasks(items: SurveyAssignment[]) {
  const groups = new Map<string, TaskGroup>();
  for (const item of items) {
    const key = item.hospitalOpen ? `open-${item.campaignId}` : item.id;
    let group = groups.get(key);
    if (!group) {
      group = { task: item, pending: [], history: [] };
      groups.set(key, group);
    }
    // A reusable blank is only an entry point, never another outstanding record.
    if (item.hospitalOpen && item.status === "todo" && !item.hospitalName) {
      if (canFill(item)) group.blank ??= item;
    } else if (canFill(item)) {
      group.pending.push(item);
    } else {
      group.history.push(item);
    }
  }
  const priority = (group: TaskGroup) => {
    if (group.pending.some((item) => item.status === "rejected")) return 0;
    if (group.pending.length || (group.blank && !group.history.length)) return 1;
    return 2;
  };
  return Array.from(groups.values()).sort((a, b) => priority(a) - priority(b));
}

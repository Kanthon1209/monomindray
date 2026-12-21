export const continuousCollection = {
  id: "collector_open", label: "自由采集 · 持续", rule: "可继续采集",
} as const;

export const freeCollectionModes = [
  continuousCollection,
  { id: "collector_single", label: "自由采集 · 单次", rule: "每人限交一份" },
] as const;

export function freeCollectionLabel(task: { distributionMode?: string; hospitalOpen?: boolean }) {
  if (task.distributionMode === "hospital") return undefined;
  const mode = freeCollectionModes.find((option) => option.id === task.distributionMode);
  return mode?.label ?? (task.hospitalOpen ? "自由采集" : undefined);
}

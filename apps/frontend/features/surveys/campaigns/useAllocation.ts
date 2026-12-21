import { useState } from "react";
import type { HospitalSearchOption } from "@/features/surveys/hospital-prefill";
import type { CampaignsState } from "./useCampaigns";

export function useAllocation({ managing, collectors, distributionMode }: CampaignsState) {
  const original = managing?.memberIds ?? [];
  const [members, setMembers] = useState<string[]>(original);
  const [activeId, setActiveId] = useState(original[0] || "");
  const [added, setAdded] = useState<Record<string, HospitalSearchOption[]>>({});
  const free = distributionMode !== "hospital";
  const readOnly = !!managing && managing.status !== "active";
  const existing = managing?.assignments ?? [];
  const names = new Map(original.map((id, index) => [id, managing?.assigneeNames?.[index]]));
  for (const user of collectors) names.set(user.id, user.name || user.email);
  const nameOf = (id: string) => names.get(id) || "原采集员";

  const owners = new Map<string, string>();
  for (const row of existing) {
    if (row.hospitalId) owners.set(row.hospitalId, row.assigneeId);
  }
  for (const id of members) {
    for (const hospital of added[id] || []) owners.set(hospital.id, id);
  }

  const selectMember = (id: string) => {
    if (readOnly) return;
    if (free) {
      setMembers([id]);
      setActiveId(id);
    } else if (!members.includes(id)) {
      setMembers([...members, id]);
      setActiveId(id);
    } else if (!original.includes(id) && !added[id]?.length) {
      const next = members.filter((member) => member !== id);
      setMembers(next);
      if (id === activeId) setActiveId(next[0] || "");
    }
  };

  const addClient = (client: HospitalSearchOption) => {
    if (!activeId || readOnly || owners.has(client.id)) return;
    setAdded({ ...added, [activeId]: [...(added[activeId] || []), client] });
  };

  const removeClient = (id: string) => {
    setAdded({ ...added, [activeId]: (added[activeId] || []).filter((client) => client.id !== id) });
  };

  const moveClient = (client: HospitalSearchOption, target: string) => {
    if (readOnly || target === activeId || !members.includes(target) || owners.get(client.id) !== activeId) return;
    setAdded({
      ...added,
      [activeId]: added[activeId].filter((item) => item.id !== client.id),
      [target]: [...(added[target] || []), client],
    });
  };

  const unassigned = free ? [] : members.filter((id) =>
    !added[id]?.length && !existing.some((item) => item.assigneeId === id && item.hospitalId)
  );
  const allocations = members
    .filter((id) => !original.includes(id) || added[id]?.length)
    .map((id) => ({
      assigneeId: Number(id),
      hospitalIds: (added[id] || []).map((client) => Number(client.id)),
    }));
  const newCount = allocations.reduce((sum, row) => sum + row.hospitalIds.length, 0);
  return {
    members, activeId, setActiveId, added, free, readOnly, existing, original, collectors,
    unassigned, nameOf, owners, selectMember, addClient, removeClient, moveClient, allocations, newCount,
  };
}

export type AllocationState = ReturnType<typeof useAllocation>;

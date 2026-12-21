import { useState } from "react";
import type { HospitalSearchOption } from "@/features/surveys/hospital-prefill";
import type { SurveyCampaign } from "./api";
import type { CampaignsState } from "./useCampaigns";

type Assignment = NonNullable<SurveyCampaign["assignments"]>[number];
type Client = HospitalSearchOption & { original?: Assignment };

function canEdit(client: Client) {
  const row = client.original;
  return !row || (!!row.hospitalId && row.status === "todo" && (!row.submissionStatus || row.submissionStatus === "draft"));
}

export function useAllocation({ managing, collectors, distributionMode }: CampaignsState) {
  const original = managing?.memberIds ?? [];
  const [members, setMembers] = useState<string[]>(original);
  const [activeId, setActiveId] = useState(original[0] || "");
  const existing = managing?.assignments ?? [];
  const [clients, setClients] = useState<Record<string, Client[]>>(() => {
    const initial: Record<string, Client[]> = {};
    for (const row of existing) {
      (initial[row.assigneeId] ??= []).push({
        id: row.hospitalId || `assignment-${row.id}`,
        name: row.hospitalName || "未命名客户",
        original: row,
      });
    }
    return initial;
  });
  const [marked, setMarked] = useState<Set<string>>(() => new Set());
  const free = distributionMode !== "hospital";
  const readOnly = !!managing && managing.status !== "active";
  const names = new Map(original.map((id, index) => [id, managing?.assigneeNames?.[index]]));
  for (const user of collectors) names.set(user.id, user.name || user.email);
  const nameOf = (id: string) => names.get(id) || "原采集员";

  const toggleDeletion = (row: Assignment) => {
    if (readOnly || !row.deletionRevision) return;
    setMarked((previous) => {
      const next = new Set(previous);
      if (next.has(row.id)) next.delete(row.id);
      else next.add(row.id);
      return next;
    });
  };
  const deletions = existing.filter((row) => marked.has(row.id));
  const owners = new Map<string, string>();
  const retained = new Set<string>();
  const transfers = [];
  const allocations = [];
  let newCount = 0;
  const counts = new Map<string, number>();
  let total = 0;
  for (const id of members) {
    const hospitalIds = [];
    for (const client of clients[id] || []) {
      owners.set(client.id, id);
      const row = client.original;
      if (row && marked.has(row.id)) {
        retained.add(row.id);
        continue;
      }
      counts.set(id, (counts.get(id) || 0) + 1);
      total++;
      if (!row) {
        hospitalIds.push(Number(client.id));
        newCount++;
      } else {
        retained.add(row.id);
        if (row.assigneeId !== id) transfers.push({ assignmentId: Number(row.id), assigneeId: Number(id) });
      }
    }
    if (hospitalIds.length) allocations.push({ assigneeId: Number(id), hospitalIds });
  }
  const removed = existing.filter((row) => !retained.has(row.id));
  const unassigned = free ? [] : members.filter((id) => !counts.has(id));
  // Existing members leave automatically when their last client is moved or removed.
  const incomplete = unassigned.filter((id) => !original.includes(id));
  const selectMember = (id: string) => {
    if (readOnly) return;
    if (free) {
      setMembers([id]);
      setActiveId(id);
    } else if (!members.includes(id)) {
      setMembers([...members, id]);
      setActiveId(id);
    } else if (!clients[id]?.length) {
      const next = members.filter((member) => member !== id);
      setMembers(next);
      if (id === activeId) setActiveId(next[0] || "");
    }
  };

  const addClient = (client: HospitalSearchOption) => {
    if (!activeId || readOnly || owners.has(client.id)) return;
    // Re-selecting a removed customer restores the original answer and assignment.
    const original = removed.find((item) => item.hospitalId === client.id);
    setClients({ ...clients, [activeId]: [{ ...client, original }, ...(clients[activeId] || [])] });
  };

  const moveClient = (client: Client, target?: string) => {
    if (readOnly || !canEdit(client) || target === activeId || (target && !members.includes(target))) return;
    const next = { ...clients, [activeId]: clients[activeId].filter((item) => item !== client) };
    if (target) next[target] = [client, ...(clients[target] || [])];
    setClients(next);
  };

  return {
    members, activeId, setActiveId, clients, free, readOnly, collectors, canEdit,
    unassigned, incomplete, nameOf, owners, selectMember, addClient, moveClient,
    allocations, newCount, total, counts, transfers, removed, marked, deletions, toggleDeletion,
  };
}

export type AllocationState = ReturnType<typeof useAllocation>;

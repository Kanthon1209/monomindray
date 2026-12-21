import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AllocationState } from "./useAllocation";

export function DeleteAnswersDialog({ plan, title, onCancel, onConfirm }: {
  plan: AllocationState;
  title: string;
  onCancel: () => void;
  onConfirm: (confirmation: string) => void;
}) {
  const [value, setValue] = useState("");
  const phrase = `删除${plan.deletions.length}份答卷`;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent className="gap-4 p-5 sm:max-w-md sm:p-6">
        <DialogHeader className="min-w-0 pr-6">
          <DialogTitle>确认删除 {plan.deletions.length} 份答卷？</DialogTitle>
          <DialogDescription className="break-words">
            保存后将从「{title}」移除以下分配。草稿、已驳回答卷及驳回意见将永久删除，无法恢复。客户档案保留。
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-48 min-w-0 divide-y overflow-y-auto rounded-lg border px-3 text-sm">
          {[...plan.deletions, ...plan.removed].map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0 break-words">{row.hospitalName || "未命名客户"}
                <span className="block text-xs text-muted-foreground">{plan.nameOf(row.assigneeId)}</span>
              </span>
              {plan.marked.has(row.id) ? (
                <span className="shrink-0 text-xs text-destructive">
                  {row.status === "rejected" ? "删除已驳回答卷" : "删除草稿"}
                </span>
              ) : <span className="shrink-0 text-xs text-muted-foreground">仅移除分配</span>}
            </li>
          ))}
        </ul>
        <div className="space-y-2">
          <Label htmlFor="delete-answers">请输入「{phrase}」确认</Label>
          <Input id="delete-answers" value={value} autoComplete="off"
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault(); }} />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>返回编辑</Button>
          <Button type="button" variant="destructive" disabled={value !== phrase}
            onClick={() => onConfirm(value)}>删除并保存</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

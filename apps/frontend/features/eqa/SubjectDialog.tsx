import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import type { EqaFieldNode } from "./api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type FormState = {
  name: string;
  code: string;
  valueType: "group" | "boolean";
  parentCode: string;
  sortOrder: string;
};

export function SubjectDialog({
  dialogOpen,
  closeDialog,
  saving,
  editingCode,
  form,
  setForm,
  fieldError,
  groups,
  onSubmit,
}: {
  dialogOpen: boolean;
  closeDialog: (open: boolean) => void;
  saving: boolean;
  editingCode: string | null;
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  fieldError: string | null;
  groups: EqaFieldNode[];
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(open) => {
        if (!saving) closeDialog(open);
      }}
    >
      <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-10">
          <DialogTitle>
            {editingCode
              ? `编辑${form.valueType === "group" ? "分组" : "科目"}`
              : `新增${form.valueType === "group" ? "分组" : "科目"}`}
          </DialogTitle>
          <DialogDescription>
            {form.valueType === "group"
              ? "例如国家室间质评、省级室间质评。"
              : "请选择所属分组，科目编码创建后不可修改。"}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={onSubmit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pt-4"
        >
          {fieldError ? <p className="text-sm text-destructive">{fieldError}</p> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>类型 *</Label>
              <Select
                value={form.valueType}
                onValueChange={(v) => {
                  const valueType = v as FormState["valueType"];
                  setForm((f) => ({
                    ...f,
                    valueType,
                    parentCode: valueType === "group" ? "" : f.parentCode || "scope.national",
                  }));
                }}
                disabled={!!editingCode}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="group">分组</SelectItem>
                  <SelectItem value="boolean">科目</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.valueType !== "group" ? (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>父分组 *</Label>
                <Select
                  value={form.parentCode || undefined}
                  onValueChange={(v) => setForm((f) => ({ ...f, parentCode: v }))}
                  disabled={!!editingCode}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="选择父分组" />
                  </SelectTrigger>
                  <SelectContent>
                    {groups.map((g) => (
                      <SelectItem key={g.code} value={g.code}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="space-y-1.5 sm:col-span-2">
              <Label>名称 *</Label>
              <Input
                required
                value={form.name}
                placeholder={form.valueType === "group" ? "如 国家室间质评" : "如 常规化学A"}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>编码 *</Label>
              <Input
                required
                value={form.code}
                placeholder={form.valueType === "group" ? "scope.national" : "national.chem_a"}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                disabled={!!editingCode}
              />
            </div>
            <div className="space-y-1.5">
              <Label>排序</Label>
              <Input
                type="number"
                value={form.sortOrder}
                onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter className="sticky bottom-0 z-10 -mx-5 gap-2 border-t bg-background px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:justify-end [&>button]:w-full sm:[&>button]:w-auto">
            <Button
              type="button"
              variant="outline"
              onClick={() => closeDialog(false)}
              disabled={saving}
            >
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {editingCode ? "保存修改" : `新增${form.valueType === "group" ? "分组" : "科目"}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

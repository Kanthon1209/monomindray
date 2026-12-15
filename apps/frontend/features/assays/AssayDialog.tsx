import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  kind: "line" | "category" | "item";
  parentCode: string;
  sortOrder: string;
  status: string;
};

export function kindLabel(kind: string) {
  if (kind === "line") return "检测线";
  if (kind === "category") return "类别";
  return "细项";
}

export function AssayDialog({
  dialogOpen,
  closeDialog,
  saving,
  editingId,
  form,
  setForm,
  error,
  parentOptions,
  onSubmit,
}: {
  dialogOpen: boolean;
  closeDialog: (open: boolean) => void;
  saving: boolean;
  editingId: string | null;
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  error: string | null;
  parentOptions: { name: string; code: string }[];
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
            {editingId ? `编辑${kindLabel(form.kind)}` : `新增${kindLabel(form.kind)}`}
          </DialogTitle>
          <DialogDescription>
            {form.kind === "line"
              ? "例如生化、免疫、凝血、血球。"
              : form.kind === "category"
                ? "请选择所属检测线，例如肝功类、肿瘤标志物。"
                : "细项是叶下级项目，医院开展项目只挂细项。"}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={onSubmit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pt-4"
        >
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>层级 *</Label>
              <Select
                value={form.kind}
                onValueChange={(v) => {
                  const kind = v as FormState["kind"];
                  setForm((f) => ({
                    ...f,
                    kind,
                    parentCode: kind === "line" ? "" : f.parentCode,
                  }));
                }}
                disabled={!!editingId}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="line">检测线</SelectItem>
                  <SelectItem value="category">类别</SelectItem>
                  <SelectItem value="item">细项</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.kind !== "line" ? (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>上级项目 *</Label>
                <Select
                  value={form.parentCode || undefined}
                  onValueChange={(v) => setForm((f) => ({ ...f, parentCode: v }))}
                  disabled={!!editingId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="选择上级项目" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {parentOptions.map((o) => (
                      <SelectItem key={o.code} value={o.code}>
                        {o.name}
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
                placeholder={form.kind === "item" ? "如 ALT" : "如 生化项目"}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>编码 *</Label>
              <Input
                required
                value={form.code}
                placeholder={form.kind === "item" ? "biochem.liver.alt" : "biochem"}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                disabled={!!editingId}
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
            <div className="space-y-1.5">
              <Label>状态</Label>
              <Select
                value={form.status}
                onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">启用</SelectItem>
                  <SelectItem value="inactive">停用</SelectItem>
                </SelectContent>
              </Select>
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
              {editingId ? "保存修改" : `新增${kindLabel(form.kind)}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import type { TemplateManager } from "./useTemplateManager";

export function SectionDialog({ manager }: { manager: TemplateManager }) {
  const {
    sectionDialogOpen,
    setSectionDialogOpen,
    renamingSection,
    sectionName,
    setSectionName,
    onSaveSection,
    saving,
  } = manager;
  return (
    <>
      <Dialog open={sectionDialogOpen} onOpenChange={setSectionDialogOpen}>
        <DialogContent className="flex min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
          <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
            <DialogTitle>{renamingSection ? "重命名分组" : "新建分组"}</DialogTitle>
            <DialogDescription className="sr-only">编辑分组名称</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-2 overflow-y-auto overscroll-contain px-5 py-4">
            <Label>分组名称</Label>
            <Input
              value={sectionName}
              onChange={(e) => setSectionName(e.target.value)}
              placeholder="例如：设备信息"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onSaveSection();
                }
              }}
            />
          </div>
          <DialogFooter className="shrink-0 border-t bg-muted/25 px-5 py-3">
            <Button type="button" variant="outline" onClick={() => setSectionDialogOpen(false)}>
              取消
            </Button>
            <Button type="button" disabled={saving} onClick={onSaveSection}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

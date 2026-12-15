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
import { slugifyKey } from "@/features/surveys/templates/schemaRules";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import type { TemplateManager } from "./useTemplateManager";

export function TemplateDialogs({ manager }: { manager: TemplateManager }) {
  const {
    createOpen,
    setCreateOpen,
    createDraft,
    setCreateDraft,
    creating,
    onCreateTemplate,
    metaOpen,
    setMetaOpen,
    metaDraft,
    setMetaDraft,
    onSaveMeta,
    saving,
  } = manager;
  return (
    <>
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="flex min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
          <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
            <DialogTitle>新建模板</DialogTitle>
            <DialogDescription className="sr-only">新建问卷模板</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
            <div className="space-y-2">
              <Label>标题</Label>
              <Input
                value={createDraft.title}
                onChange={(e) => {
                  const title = e.target.value;
                  setCreateDraft((d) => ({
                    ...d,
                    title,
                    code: d.code || slugifyKey(title),
                  }));
                }}
                placeholder="例如：化免客户档案采集"
              />
            </div>
            <div className="space-y-2">
              <Label>编码</Label>
              <Input
                value={createDraft.code}
                onChange={(e) => setCreateDraft((d) => ({ ...d, code: e.target.value.trim() }))}
                placeholder="例如：immuno_archive_v2"
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                仅字母、数字、下划线与短横线，全局唯一。
              </p>
            </div>
            <div className="space-y-2">
              <Label>说明（可选）</Label>
              <Input
                value={createDraft.description}
                onChange={(e) => setCreateDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="模板用途简述"
              />
            </div>
          </div>
          <DialogFooter className="shrink-0 border-t bg-muted/25 px-5 py-3">
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              取消
            </Button>
            <Button onClick={onCreateTemplate} disabled={creating}>
              {creating ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              创建
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={metaOpen} onOpenChange={setMetaOpen}>
        <DialogContent className="flex min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
          <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
            <DialogTitle>修改模板名称</DialogTitle>
            <DialogDescription className="sr-only">编辑模板标题与说明</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
            <div className="space-y-2">
              <Label>模板名称</Label>
              <Input
                value={metaDraft.title}
                onChange={(e) => setMetaDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder="例如：化免客户档案采集"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void onSaveMeta();
                  }
                }}
              />
            </div>
            <div className="space-y-2">
              <Label>说明（可选）</Label>
              <Input
                value={metaDraft.description}
                onChange={(e) => setMetaDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="模板用途简述"
              />
            </div>
            <p className="text-xs text-muted-foreground">编码创建后不可修改；仅可改名称与说明。</p>
          </div>
          <DialogFooter className="shrink-0 border-t bg-muted/25 px-5 py-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMetaOpen(false)}
              disabled={saving}
            >
              取消
            </Button>
            <Button type="button" disabled={saving} onClick={() => void onSaveMeta()}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

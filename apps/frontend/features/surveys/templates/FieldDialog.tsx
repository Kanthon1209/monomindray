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
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  resolveFieldTypeFromMapping,
  typeLabel,
  applyCatalogField,
  resolveTarget,
  resolveEnumOptions,
  formatEnumOptions,
} from "@/features/surveys/templates/fieldMapping";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import type { TemplateManager } from "./useTemplateManager";

export function FieldDialog({ manager }: { manager: TemplateManager }) {
  const {
    fieldDialogOpen,
    setFieldDialogOpen,
    fieldMode,
    fieldDraft,
    setFieldDraft,
    sectionOptions,
    catalogByTarget,
    catalogByDomain,
    saving,
    onDeleteField,
    onSaveField,
  } = manager;
  return (
    <>
      <Dialog open={fieldDialogOpen} onOpenChange={setFieldDialogOpen}>
        <DialogContent className="flex min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
            <DialogTitle>{fieldMode === "edit" ? "编辑字段" : "新建字段"}</DialogTitle>
            <DialogDescription className="sr-only">配置问卷字段</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
            <div className="space-y-2">
              <Label>显示名称</Label>
              <Input
                value={fieldDraft.label}
                onChange={(e) => setFieldDraft((d) => ({ ...d, label: e.target.value }))}
                placeholder="例如：医院名称"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>所属分组</Label>
                <Select
                  value={fieldDraft.section}
                  onValueChange={(v) => setFieldDraft((d) => ({ ...d, section: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="选择分组" />
                  </SelectTrigger>
                  <SelectContent>
                    {sectionOptions.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>类型</Label>
                <Select value={resolveFieldTypeFromMapping(fieldDraft)} disabled>
                  <SelectTrigger className="opacity-80">
                    <SelectValue>{typeLabel(resolveFieldTypeFromMapping(fieldDraft))}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="text">文本</SelectItem>
                    <SelectItem value="number">数字</SelectItem>
                    <SelectItem value="date">日期</SelectItem>
                    <SelectItem value="boolean">是/否</SelectItem>
                    <SelectItem value="enum">单选</SelectItem>
                    <SelectItem value="string_array">多选数组</SelectItem>
                    <SelectItem value="competitor_list">竞品列表</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  类型随所选客户属性确定。
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <Label>采集目标</Label>
              <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                客户（医院）实体属性
              </div>
              <p className="text-xs text-muted-foreground">
                普通字段从客户属性目录勾选。设备列表 / 室间质评请用模板下方「客户属性 ·
                特殊块」插入（需先有医院名称）。检测覆盖由设备列表推导。
              </p>
            </div>
            <div className="space-y-2">
              <Label>目录字段</Label>
              <Select
                value={fieldDraft.catalogTarget || fieldDraft.attribute || undefined}
                onValueChange={(v) => {
                  const field = catalogByTarget.get(v);
                  if (!field) return;
                  setFieldDraft((d) => applyCatalogField(d, field, fieldMode));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="选择目录字段" />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                  {(catalogByDomain.hospital || [])
                    .filter(
                      (f) =>
                        f.domain !== "eqa" &&
                        f.domain !== "assay" &&
                        f.domain !== "device" &&
                        f.valueType !== "eqa_block" &&
                        f.valueType !== "assay_block" &&
                        f.valueType !== "device_block" &&
                        !f.storageTarget.startsWith("eqa.") &&
                        !f.storageTarget.startsWith("assay.") &&
                        !f.storageTarget.startsWith("device.") &&
                        !f.storageTarget.includes("mindrayProjects") &&
                        !f.storageTarget.includes("newProjects"),
                    )
                    .map((f) => (
                      <SelectItem key={f.code} value={f.storageTarget}>
                        {f.section ? `${f.section} / ` : ""}
                        {f.label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              {resolveTarget(fieldDraft) ? (
                <p className="font-mono text-xs text-muted-foreground">
                  → {resolveTarget(fieldDraft)}
                </p>
              ) : null}
              {(() => {
                const enumOpts = resolveEnumOptions(
                  fieldDraft.options,
                  resolveTarget(fieldDraft) || fieldDraft.catalogTarget || fieldDraft.attribute,
                  catalogByTarget,
                );
                if (!enumOpts.length) return null;
                return (
                  <div className="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    <div className="font-medium text-foreground">可选值（系统预置，不可修改）</div>
                    <div className="mt-1 leading-relaxed">{formatEnumOptions(enumOpts)}</div>
                  </div>
                );
              })()}
            </div>
            <div className="space-y-2">
              <Label>默认值（可选）</Label>
              <Input
                value={fieldDraft.defaultValue}
                onChange={(e) => setFieldDraft((d) => ({ ...d, defaultValue: e.target.value }))}
                placeholder="可选"
              />
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={fieldDraft.required}
                  onChange={(e) => setFieldDraft((d) => ({ ...d, required: e.target.checked }))}
                />
                必填
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={fieldDraft.locked}
                  onChange={(e) => setFieldDraft((d) => ({ ...d, locked: e.target.checked }))}
                />
                锁定（采集员不可改）
              </label>
            </div>
          </div>
          <DialogFooter className="shrink-0 border-t bg-muted/25 px-5 py-3">
            {fieldMode === "edit" ? (
              <Button type="button" variant="destructive" disabled={saving} onClick={onDeleteField}>
                删除
              </Button>
            ) : (
              <span />
            )}
            <div className="flex flex-1 justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFieldDialogOpen(false)}>
                取消
              </Button>
              <Button type="button" disabled={saving} onClick={onSaveField}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                保存
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

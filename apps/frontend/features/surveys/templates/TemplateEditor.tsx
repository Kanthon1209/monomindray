import { type SurveyTemplate } from "@/features/surveys/templates/api";
import {
  normalizeSchema,
  groupBySection,
  schemaHasHospitalIdentity,
} from "@/features/surveys/templates/schemaRules";
import { Button } from "@/components/ui/button";
import { Pencil, GripVertical, Trash2, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  typeLabel,
  resolveEnumOptions,
  formatEnumOptions,
} from "@/features/surveys/templates/fieldMapping";
import type { TemplateManager } from "./useTemplateManager";

export function TemplateEditor({
  manager,
  item,
}: {
  manager: TemplateManager;
  item: SurveyTemplate;
}) {
  const {
    saving,
    openEditMeta,
    dragOverSectionName,
    setDragOverSectionName,
    dragSectionName,
    setDragSectionName,
    reorderSections,
    setDragFieldKey,
    openRenameSection,
    onDeleteSection,
    setDragOverFieldKey,
    dragOverFieldKey,
    dragFieldKey,
    reorderFields,
    openEditField,
    catalogByTarget,
    openCreateField,
    openCreateSection,
    error,
    onInsertEqaBlock,
    onInsertDeviceBlock,
  } = manager;

  const schema = normalizeSchema(item.schema);
  const groups = groupBySection(schema);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-xl border bg-card shadow-xs px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted-foreground">模板名称</div>
          <div className="truncate text-sm font-medium">{item.title}</div>
          {item.description ? (
            <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">暂无说明</p>
          )}
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            编码 {item.code}（创建后不可改）
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 shrink-0"
          disabled={saving}
          onClick={(e) => openEditMeta(item, e)}
        >
          <Pencil className="mr-1 h-3.5 w-3.5" />
          修改名称
        </Button>
      </div>
      <div className="space-y-4">
        {groups.map(({ section, fields }) => (
          <div
            key={section}
            onDragOver={(e) => {
              // Accept section drops only (not field cards)
              if (!Array.from(e.dataTransfer.types).includes("application/x-mindray-section")) {
                return;
              }
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "move";
              if (dragOverSectionName !== section) {
                setDragOverSectionName(section);
              }
            }}
            onDragLeave={() => {
              if (dragOverSectionName === section) setDragOverSectionName(null);
            }}
            onDrop={(e) => {
              if (!Array.from(e.dataTransfer.types).includes("application/x-mindray-section")) {
                return;
              }
              e.preventDefault();
              e.stopPropagation();
              const from =
                e.dataTransfer.getData("application/x-mindray-section") || dragSectionName;
              setDragOverSectionName(null);
              setDragSectionName(null);
              if (from) void reorderSections(item, from, section);
            }}
            className={`rounded-md transition ${
              dragOverSectionName === section && dragSectionName !== section
                ? "ring-2 ring-primary/40"
                : ""
            } ${dragSectionName === section ? "opacity-60" : ""}`}
          >
            <div className="mb-2 flex items-center gap-2">
              <span
                draggable
                title="拖动调整分组顺序"
                className="inline-flex cursor-grab items-center text-muted-foreground active:cursor-grabbing"
                onDragStart={(e) => {
                  e.stopPropagation();
                  setDragSectionName(section);
                  setDragFieldKey(null);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("application/x-mindray-section", section);
                  // Some browsers require text/plain for DnD to work
                  e.dataTransfer.setData("text/plain", `section:${section}`);
                }}
                onDragEnd={() => {
                  setDragSectionName(null);
                  setDragOverSectionName(null);
                }}
              >
                <GripVertical className="h-4 w-4" aria-hidden />
              </span>
              <button
                type="button"
                className="text-sm font-medium hover:underline"
                onClick={(e) => {
                  e.stopPropagation();
                  openRenameSection(item, section);
                }}
              >
                {section}
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground"
                title="删除分组"
                disabled={saving}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSection(item, section);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => (
                <div
                  key={f.key}
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation();
                    setDragFieldKey(f.key);
                    setDragSectionName(null);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("application/x-mindray-field", f.key);
                    e.dataTransfer.setData("text/plain", f.key);
                  }}
                  onDragEnd={() => {
                    setDragFieldKey(null);
                    setDragOverFieldKey(null);
                  }}
                  onDragOver={(e) => {
                    // Let section drops bubble to the group container
                    if (
                      Array.from(e.dataTransfer.types).includes("application/x-mindray-section")
                    ) {
                      return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverFieldKey !== f.key) setDragOverFieldKey(f.key);
                  }}
                  onDragLeave={() => {
                    if (dragOverFieldKey === f.key) setDragOverFieldKey(null);
                  }}
                  onDrop={(e) => {
                    // Let section drops bubble to the group container
                    if (
                      Array.from(e.dataTransfer.types).includes("application/x-mindray-section")
                    ) {
                      return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    const from =
                      e.dataTransfer.getData("application/x-mindray-field") ||
                      e.dataTransfer.getData("text/plain") ||
                      dragFieldKey;
                    setDragOverFieldKey(null);
                    setDragFieldKey(null);
                    if (from && !from.startsWith("section:")) {
                      void reorderFields(item, from, f.key);
                    }
                  }}
                  className={`rounded-xl border bg-card shadow-xs text-left text-sm transition hover:border-primary/40 hover:bg-accent/40 ${
                    dragOverFieldKey === f.key && dragFieldKey !== f.key
                      ? "border-primary ring-1 ring-primary/40"
                      : ""
                  } ${dragFieldKey === f.key ? "opacity-60" : ""}`}
                >
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditField(item, f);
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 font-medium">
                        <GripVertical
                          className="h-3.5 w-3.5 shrink-0 cursor-grab text-muted-foreground"
                          aria-hidden
                        />
                        <span className="truncate">{f.label}</span>
                      </span>
                      <div className="flex items-center gap-1">
                        {f.type === "assay_block" ? <Badge variant="outline">旧</Badge> : null}
                        {f.locked ? <Badge variant="secondary">锁定</Badge> : null}
                        {f.required ? <Badge variant="outline">必填</Badge> : null}
                      </div>
                    </div>
                    {f.type === "eqa_block" ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        国考/省考可选 → 展开科目复选（字典）
                      </p>
                    ) : f.type === "assay_block" ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        旧块 · 建议改用设备列表覆盖；点击查看说明
                      </p>
                    ) : f.type === "device_block" ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        设备列表 → 所属检测线 + 细项（写回客户设备）
                      </p>
                    ) : f.target ? (
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">→ {f.target}</p>
                    ) : null}
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {typeLabel(f.type || "text")}
                    </p>
                    {(() => {
                      const enumOpts = resolveEnumOptions(f.options, f.target, catalogByTarget);
                      if (!enumOpts.length) return null;
                      return (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          可选值：{formatEnumOptions(enumOpts)}
                        </p>
                      );
                    })()}
                    {f.default ? (
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        默认：{f.default}
                      </p>
                    ) : null}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="flex min-h-[64px] items-center justify-center rounded-xl border border-dashed bg-background/60 text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                disabled={saving}
                onClick={(e) => {
                  e.stopPropagation();
                  openCreateField(item, section);
                }}
                title="新建字段"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-3">
          <div>
            <p className="mb-2 text-sm font-medium text-muted-foreground">新建分组</p>
            <button
              type="button"
              className="flex min-h-[72px] w-full items-center justify-center rounded-xl border border-dashed bg-background/60 text-muted-foreground transition hover:border-primary/50 hover:text-foreground sm:min-w-[160px]"
              disabled={saving}
              onClick={(e) => {
                e.stopPropagation();
                openCreateSection(item);
              }}
              title="新建分组"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-muted-foreground">客户属性 · 特殊块</p>
            <p className="mb-2 max-w-xl text-xs text-muted-foreground">
              设备列表、室间质评挂在客户（医院）实体上。请先添加「医院名称」等身份字段再插入。检测覆盖由设备细项推导，不再提供「插入检测项目」。
            </p>
            {error ? <p className="mb-2 text-sm text-destructive">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              {(() => {
                const fields = normalizeSchema(item.schema).fields || [];
                const hasIdentity = schemaHasHospitalIdentity(fields);
                const hasEqa = fields.some((f) => f.type === "eqa_block");
                const hasAssay = fields.some((f) => f.type === "assay_block");
                const hasDevice = fields.some((f) => f.type === "device_block");
                const blockBtnClass = (already: boolean) =>
                  `flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed bg-background/60 px-4 text-sm transition sm:min-w-[140px] ${
                    already || !hasIdentity
                      ? "cursor-not-allowed text-muted-foreground/70 opacity-70"
                      : "text-muted-foreground hover:border-primary/50 hover:text-foreground"
                  }`;
                const prereqTitle = !hasIdentity
                  ? "请先添加「医院名称」字段（绑定 hospital.name）"
                  : undefined;
                return (
                  <>
                    <button
                      type="button"
                      className={blockBtnClass(hasEqa)}
                      disabled={saving || !hasIdentity || hasEqa}
                      onClick={(e) => {
                        e.stopPropagation();
                        void onInsertEqaBlock(item);
                      }}
                      title={
                        prereqTitle ||
                        (hasEqa ? "该模板已有 EQA 块，每个模板只需一个" : "插入 EQA 复合块")
                      }
                    >
                      <Plus className="h-5 w-5" />
                      <span>{hasEqa ? "已有 EQA" : "插入 EQA"}</span>
                    </button>
                    {hasAssay ? (
                      <div className="flex min-h-[72px] max-w-xs flex-col justify-center rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground sm:min-w-[180px]">
                        <span className="font-medium text-foreground">旧模板含「检测项目」块</span>
                        <span className="mt-1">
                          检测覆盖请改由设备列表采集；点击该块可查看说明并删除，避免与设备信息冲突。
                        </span>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      className={blockBtnClass(hasDevice)}
                      disabled={saving || !hasIdentity || hasDevice}
                      onClick={(e) => {
                        e.stopPropagation();
                        void onInsertDeviceBlock(item);
                      }}
                      title={
                        prereqTitle ||
                        (hasDevice
                          ? "该模板已有设备列表块，每个模板只需一个"
                          : "插入设备列表（检测线+细项）")
                      }
                    >
                      <Plus className="h-5 w-5" />
                      <span>{hasDevice ? "已有设备列表" : "插入设备列表"}</span>
                    </button>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

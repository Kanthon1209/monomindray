import {
  type SurveyTemplate,
  deleteSurveyTemplate,
  createSurveyTemplate,
} from "@/features/surveys/templates/api";
import { type MouseEvent } from "react";
import type { TemplateState } from "./useTemplateState";

export function templateActions({
  confirmDlg,
  setDeletingId,
  setError,
  setItems,
  setExpanded,
  setCreateDraft,
  setCreateOpen,
  createDraft,
  setCreating,
  setMetaTemplateId,
  setMetaDraft,
  setMetaOpen,
  items,
  metaTemplateId,
  metaDraft,
  persistSchema,
}: TemplateState) {
  const onDeleteTemplate = async (item: SurveyTemplate, e?: MouseEvent) => {
    e?.stopPropagation();
    e?.preventDefault();
    const okDel = await confirmDlg.ask({
      title: "删除模板",
      description: `确定删除模板「${item.title}」？\n（软删除：从列表隐藏，已有发放任务不受影响）`,
      confirmLabel: "删除",
    });
    if (!okDel) return;
    setDeletingId(item.id);
    setError(null);
    let res = await deleteSurveyTemplate(item.id, false);
    if (res.needsForce) {
      const ok = await confirmDlg.ask({
        title: "强制归档模板",
        description: `${res.error || "仍有发放引用此模板。"}\n\n仍要强制归档？`,
        confirmLabel: "强制归档",
      });
      if (!ok) {
        setDeletingId(null);
        return;
      }
      res = await deleteSurveyTemplate(item.id, true);
    }
    setDeletingId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    setItems((prev) => prev.filter((t) => t.id !== item.id));
    setExpanded((prev) => (prev === item.id ? null : prev));
  };

  const openCreateTemplate = () => {
    setCreateDraft({ title: "", code: "", description: "" });
    setCreateOpen(true);
  };

  const onCreateTemplate = async () => {
    const title = createDraft.title.trim();
    const code = createDraft.code.trim();
    if (!title || !code) {
      setError("请填写模板标题与编码");
      return;
    }
    setCreating(true);
    setError(null);
    const res = await createSurveyTemplate({
      title,
      code,
      description: createDraft.description.trim() || undefined,
      schema: { fields: [], sections: ["未分组"] },
    });
    setCreating(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setCreateOpen(false);
    setItems((prev) => [...prev, res.template!]);
    setExpanded(res.template!.id);
  };

  const openEditMeta = (item: SurveyTemplate, e?: MouseEvent) => {
    e?.stopPropagation();
    e?.preventDefault();
    setMetaTemplateId(item.id);
    setMetaDraft({
      title: item.title || "",
      description: item.description || "",
    });
    setMetaOpen(true);
  };

  const onSaveMeta = async () => {
    const template = items.find((t) => t.id === metaTemplateId);
    if (!template) return;
    const title = metaDraft.title.trim();
    if (!title) {
      setError("请填写模板名称");
      return;
    }
    setError(null);
    const ok = await persistSchema(template, template.schema || { fields: [], sections: [] }, {
      title,
      description: metaDraft.description.trim(),
    });
    if (ok) setMetaOpen(false);
  };

  return { onDeleteTemplate, openCreateTemplate, onCreateTemplate, openEditMeta, onSaveMeta };
}

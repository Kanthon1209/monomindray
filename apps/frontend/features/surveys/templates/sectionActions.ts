import { type SurveyTemplate } from "@/features/surveys/templates/api";
import {
  normalizeSchema,
  schemaHasCustomerDependentBlocks,
  schemaHasHospitalIdentity,
} from "@/features/surveys/templates/schemaRules";
import type { TemplateState } from "./useTemplateState";

export function sectionActions({
  setError,
  persistSchema,
  setItems,
  setSectionTemplateId,
  setRenamingSection,
  setSectionName,
  setSectionDialogOpen,
  items,
  sectionTemplateId,
  sectionName,
  renamingSection,
  confirmDlg,
}: TemplateState) {
  const reorderFields = async (template: SurveyTemplate, fromKey: string, toKey: string) => {
    if (!fromKey || !toKey || fromKey === toKey) return;
    const schema = normalizeSchema(template.schema);
    const fields = [...(schema.fields || [])];
    const fromIdx = fields.findIndex((f) => f.key === fromKey);
    const toIdx = fields.findIndex((f) => f.key === toKey);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = fields.splice(fromIdx, 1);
    const target = fields.find((f) => f.key === toKey);
    if (target?.section) {
      moved.section = target.section;
    }
    const insertAt = fields.findIndex((f) => f.key === toKey);
    // Dragging downward: place after target; upward: place before target
    if (fromIdx < toIdx) {
      fields.splice(insertAt + 1, 0, moved);
    } else {
      fields.splice(insertAt, 0, moved);
    }
    setError(null);
    await persistSchema(template, { fields, sections: schema.sections });
  };

  const reorderSections = async (
    template: SurveyTemplate,
    fromSection: string,
    toSection: string,
  ) => {
    if (!fromSection || !toSection || fromSection === toSection) return;
    const schema = normalizeSchema(template.schema);
    const sections = [...(schema.sections || [])];
    const fromIdx = sections.indexOf(fromSection);
    const toIdx = sections.indexOf(toSection);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = sections.splice(fromIdx, 1);
    // Dragging downward: place after target; upward: place before target
    if (fromIdx < toIdx) {
      sections.splice(toIdx, 0, moved);
    } else {
      sections.splice(toIdx, 0, moved);
    }
    const nextSchema = { fields: schema.fields || [], sections };
    // Optimistic update so the list jumps immediately
    const prev = template;
    setItems((list) => list.map((t) => (t.id === template.id ? { ...t, schema: nextSchema } : t)));
    setError(null);
    const ok = await persistSchema({ ...template, schema: nextSchema }, nextSchema);
    if (!ok) {
      setItems((list) => list.map((t) => (t.id === template.id ? prev : t)));
    }
  };

  const openCreateSection = (template: SurveyTemplate) => {
    setSectionTemplateId(template.id);
    setRenamingSection(null);
    setSectionName("");
    setSectionDialogOpen(true);
  };

  const openRenameSection = (template: SurveyTemplate, section: string) => {
    setSectionTemplateId(template.id);
    setRenamingSection(section);
    setSectionName(section);
    setSectionDialogOpen(true);
  };

  const onSaveSection = async () => {
    const template = items.find((t) => t.id === sectionTemplateId);
    if (!template) return;
    const name = sectionName.trim();
    if (!name) {
      setError("请填写分组名称");
      return;
    }
    const schema = normalizeSchema(template.schema);
    const sections = [...(schema.sections || [])];
    let fields = [...(schema.fields || [])];

    if (renamingSection) {
      if (name !== renamingSection && sections.includes(name)) {
        setError("分组名称已存在");
        return;
      }
      const idx = sections.indexOf(renamingSection);
      if (idx >= 0) sections[idx] = name;
      fields = fields.map((f) =>
        (f.section || "未分组") === renamingSection ? { ...f, section: name } : f,
      );
    } else {
      if (sections.includes(name)) {
        setError("分组名称已存在");
        return;
      }
      sections.push(name);
    }

    const ok = await persistSchema(template, { fields, sections });
    if (ok) setSectionDialogOpen(false);
  };

  const onDeleteSection = async (template: SurveyTemplate, section: string) => {
    const schema = normalizeSchema(template.schema);
    const count = (schema.fields || []).filter((f) => (f.section || "未分组") === section).length;
    const msg =
      count > 0
        ? `确定删除分组「${section}」及其 ${count} 个字段？`
        : `确定删除空分组「${section}」？`;
    const okDelSec = await confirmDlg.ask({
      title: "删除分组",
      description: msg,
      confirmLabel: "删除",
    });
    if (!okDelSec) return;
    const fields = (schema.fields || []).filter((f) => (f.section || "未分组") !== section);
    if (schemaHasCustomerDependentBlocks(fields) && !schemaHasHospitalIdentity(fields)) {
      setError("无法删除该分组：删除后将失去客户身份字段，但模板仍含设备/EQA（或旧检测项目块）。");
      return;
    }
    const sections = (schema.sections || []).filter((s) => s !== section);
    await persistSchema(template, { fields, sections });
  };

  return {
    reorderFields,
    reorderSections,
    openCreateSection,
    openRenameSection,
    onSaveSection,
    onDeleteSection,
  };
}

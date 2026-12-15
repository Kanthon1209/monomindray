import { type SurveyTemplate } from "@/features/surveys/templates/api";
import {
  emptyFieldDraft,
  draftFromField,
  resolveTarget,
  resolveFieldTypeFromMapping,
  resolveOptionsSource,
} from "@/features/surveys/templates/fieldMapping";
import { type SurveyField } from "@/features/surveys/schema";
import { specialBlockInfo } from "@/features/surveys/templates/specialBlocks";
import {
  normalizeSchema,
  deriveFieldKeyFromCatalog,
  ensureUniqueFieldKey,
  schemaHasCustomerDependentBlocks,
  schemaHasHospitalIdentity,
  CUSTOMER_BLOCK_PREREQ_MSG,
} from "@/features/surveys/templates/schemaRules";
import type { TemplateState } from "./useTemplateState";

export function fieldActions({
  setEditingTemplateId,
  setFieldMode,
  setEditingOriginalKey,
  setFieldDraft,
  setFieldDialogOpen,
  setError,
  setSpecialBlockTemplateId,
  setSpecialBlockField,
  setSpecialBlockOpen,
  items,
  editingTemplateId,
  fieldDraft,
  catalogByTarget,
  fieldMode,
  editingOriginalKey,
  persistSchema,
  confirmDlg,
}: TemplateState) {
  const openCreateField = (template: SurveyTemplate, section: string) => {
    setEditingTemplateId(template.id);
    setFieldMode("create");
    setEditingOriginalKey(null);
    setFieldDraft(emptyFieldDraft(section));
    setFieldDialogOpen(true);
  };

  const openEditField = (template: SurveyTemplate, field: SurveyField) => {
    if (specialBlockInfo(field)) {
      setError(null);
      setSpecialBlockTemplateId(template.id);
      setSpecialBlockField(field);
      setSpecialBlockOpen(true);
      return;
    }
    setEditingTemplateId(template.id);
    setFieldMode("edit");
    setEditingOriginalKey(field.key);
    setFieldDraft(draftFromField(field));
    setFieldDialogOpen(true);
  };

  const onSaveField = async () => {
    const template = items.find((t) => t.id === editingTemplateId);
    if (!template) return;
    const label = fieldDraft.label.trim();
    if (!label) {
      setError("请填写字段名称");
      return;
    }
    const section = fieldDraft.section.trim() || "未分组";
    const target = resolveTarget(fieldDraft);
    if (!target) {
      setError("请从可采集字段目录中选择绑定字段");
      return;
    }
    if (!catalogByTarget.has(target)) {
      setError(`映射「${target}」不在可采集字段目录中`);
      return;
    }

    const schema = normalizeSchema(template.schema);
    const cat = catalogByTarget.get(target);
    const existingKeys = (schema.fields || []).map((f) => f.key);
    let key: string;
    if (fieldMode === "edit" && editingOriginalKey) {
      // Preserve original key so existing answer bags stay aligned
      key = editingOriginalKey;
    } else {
      const base =
        (fieldDraft.key.trim() && /^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(fieldDraft.key.trim())
          ? fieldDraft.key.trim()
          : null) ||
        (cat
          ? deriveFieldKeyFromCatalog(cat)
          : deriveFieldKeyFromCatalog({
              code: target,
              storageTarget: target,
            }));
      key = ensureUniqueFieldKey(base, existingKeys);
    }
    if (!/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(key)) {
      setError("自动生成的字段 key 无效，请重新选择目录字段");
      return;
    }
    const fieldType = cat?.valueType || resolveFieldTypeFromMapping(fieldDraft);
    const optionsSource =
      (cat?.optionsSource as SurveyField["optionsSource"] | undefined) ||
      resolveOptionsSource(fieldDraft);
    const enumOptions = cat?.enumValues?.length ? cat.enumValues : fieldDraft.options;
    const nextField: SurveyField = {
      key,
      label,
      section,
      required: fieldDraft.required,
      type: fieldType,
      target,
      ...(optionsSource ? { optionsSource } : {}),
      ...(enumOptions?.length ? { options: enumOptions } : {}),
      ...(fieldDraft.defaultValue.trim() ? { default: fieldDraft.defaultValue.trim() } : {}),
      ...(fieldDraft.locked ? { locked: true } : {}),
    };

    const fields = [...(schema.fields || [])];
    if (fieldMode === "edit" && editingOriginalKey) {
      const idx = fields.findIndex((f) => f.key === editingOriginalKey);
      if (idx < 0) {
        setError("原字段不存在");
        return;
      }
      fields[idx] = nextField;
    } else {
      fields.push(nextField);
    }

    if (schemaHasCustomerDependentBlocks(fields) && !schemaHasHospitalIdentity(fields)) {
      setError(CUSTOMER_BLOCK_PREREQ_MSG);
      return;
    }

    const sections = schema.sections || [];
    if (!sections.includes(section)) sections.push(section);

    const ok = await persistSchema(template, { fields, sections });
    if (ok) setFieldDialogOpen(false);
  };

  const onDeleteField = async () => {
    if (fieldMode !== "edit" || !editingOriginalKey) return;
    const template = items.find((t) => t.id === editingTemplateId);
    if (!template) return;
    const okDelField = await confirmDlg.ask({
      title: "删除字段",
      description: `确定删除字段「${fieldDraft.label || editingOriginalKey}」？`,
      confirmLabel: "删除",
    });
    if (!okDelField) return;
    const schema = normalizeSchema(template.schema);
    const fields = (schema.fields || []).filter((f) => f.key !== editingOriginalKey);
    if (schemaHasCustomerDependentBlocks(fields) && !schemaHasHospitalIdentity(fields)) {
      setError(
        "无法删除：模板仍含设备/EQA（或旧检测项目块），必须保留「医院名称」等客户身份字段。",
      );
      return;
    }
    const ok = await persistSchema(template, { fields, sections: schema.sections });
    if (ok) setFieldDialogOpen(false);
  };

  return { openCreateField, openEditField, onSaveField, onDeleteField };
}

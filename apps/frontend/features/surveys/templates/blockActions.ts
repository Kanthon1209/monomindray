import {
  normalizeSchema,
  schemaHasCustomerDependentBlocks,
  schemaHasHospitalIdentity,
  CUSTOMER_BLOCK_PREREQ_MSG,
  ensureUniqueFieldKey,
} from "@/features/surveys/templates/schemaRules";
import { orderDeviceCollectFields } from "@/features/surveys/templates/specialBlocks";
import { normalizeDeviceSubFieldOrder, type DeviceSubFieldKey, normalizeDeviceSubFieldRequired } from "@/features/devices/deviceBlock";
import { type SurveyTemplate } from "@/features/surveys/templates/api";
import { type SurveyField } from "@/features/surveys/schema";
import type { TemplateState } from "./useTemplateState";

export function blockActions({
  specialBlockTemplateId,
  specialBlockField,
  items,
  setError,
  persistSchema,
  setSpecialBlockOpen,
  setSpecialBlockField,
  setSpecialBlockTemplateId,
  setItems,
}: TemplateState) {
  const onDeleteSpecialBlock = async () => {
    if (!specialBlockTemplateId || !specialBlockField) return;
    const template = items.find((t) => t.id === specialBlockTemplateId);
    if (!template) return;
    const schema = normalizeSchema(template.schema);
    const fields = (schema.fields || []).filter((f) => f.key !== specialBlockField.key);
    if (schemaHasCustomerDependentBlocks(fields) && !schemaHasHospitalIdentity(fields)) {
      setError("无法删除：模板仍含设备/EQA，必须保留「医院名称」等客户身份字段。");
      return;
    }
    setError(null);
    const ok = await persistSchema(template, { fields, sections: schema.sections });
    if (ok) {
      setSpecialBlockOpen(false);
      setSpecialBlockField(null);
      setSpecialBlockTemplateId(null);
    }
  };

  const reorderDeviceSubField = async (key: string, dir: -1 | 1) => {
    if (!specialBlockTemplateId || !specialBlockField) return;
    if ((specialBlockField.type || "").toLowerCase() !== "device_block") return;
    const template = items.find((t) => t.id === specialBlockTemplateId);
    if (!template) return;
    const prevField = specialBlockField;
    const ordered = orderDeviceCollectFields(specialBlockField);
    const idx = ordered.findIndex((f) => f.key === key);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= ordered.length) return;
    const keys = ordered.map((f) => f.key);
    const tmp = keys[idx];
    keys[idx] = keys[nextIdx]!;
    keys[nextIdx] = tmp!;
    // Persist short keys so fill UI / preview share one canonical order.
    const shortKeys = normalizeDeviceSubFieldOrder(keys);
    const schema = normalizeSchema(template.schema);
    const fields = (schema.fields || []).map((f) =>
      f.key === specialBlockField.key ? { ...f, subFieldOrder: shortKeys } : f,
    );
    // Optimistic: list + preview update immediately.
    setSpecialBlockField({ ...specialBlockField, subFieldOrder: shortKeys });
    setItems((prev) =>
      prev.map((t) =>
        t.id !== template.id
          ? t
          : {
              ...t,
              schema: { fields, sections: schema.sections },
            },
      ),
    );
    setError(null);
    const ok = await persistSchema(
      { ...template, schema: { fields, sections: schema.sections } },
      { fields, sections: schema.sections },
    );
    if (!ok) {
      setSpecialBlockField(prevField);
      setItems((prev) => prev.map((t) => (t.id === template.id ? template : t)));
    }
  };

  const toggleDeviceSubFieldRequired = async (key: string) => {
    if (!specialBlockTemplateId || !specialBlockField) return;
    if ((specialBlockField.type || "").toLowerCase() !== "device_block") return;
    const template = items.find((t) => t.id === specialBlockTemplateId);
    if (!template) return;
    const prevField = specialBlockField;
    const short = key.replace(/^devices\[\]\./, "") as DeviceSubFieldKey;
    const current = new Set(normalizeDeviceSubFieldRequired(specialBlockField.subFieldRequired));
    if (current.has(short)) current.delete(short);
    else current.add(short);
    // Persist explicit list (even empty) so defaults no longer apply.
    const nextRequired = normalizeDeviceSubFieldOrder(Array.from(current)).filter((k) =>
      current.has(k),
    );
    const schema = normalizeSchema(template.schema);
    const fields = (schema.fields || []).map((f) =>
      f.key === specialBlockField.key ? { ...f, subFieldRequired: nextRequired } : f,
    );
    setSpecialBlockField({
      ...specialBlockField,
      subFieldRequired: nextRequired,
    });
    setItems((prev) =>
      prev.map((t) =>
        t.id !== template.id
          ? t
          : {
              ...t,
              schema: { fields, sections: schema.sections },
            },
      ),
    );
    setError(null);
    const saved = await persistSchema(
      { ...template, schema: { fields, sections: schema.sections } },
      { fields, sections: schema.sections },
    );
    if (!saved) {
      setSpecialBlockField(prevField);
      setItems((prev) => prev.map((t) => (t.id === template.id ? template : t)));
      return;
    }
    const synced = (saved.schema?.fields || []).find((f) => f.key === specialBlockField.key);
    if (synced) setSpecialBlockField(synced);
  };

  const onInsertEqaBlock = async (template: SurveyTemplate, section?: string) => {
    const schema = normalizeSchema(template.schema);
    if (!schemaHasHospitalIdentity(schema.fields)) {
      setError(CUSTOMER_BLOCK_PREREQ_MSG);
      return;
    }
    if ((schema.fields || []).some((f) => f.type === "eqa_block")) {
      setError("该模板已有 EQA 块，每个模板只需一个");
      return;
    }
    const sec = (section || "室间质评").trim() || "室间质评";
    const key = ensureUniqueFieldKey(
      "eqa",
      (schema.fields || []).map((f) => f.key),
    );
    const nextField: SurveyField = {
      key,
      label: "室间质评",
      section: sec,
      type: "eqa_block",
      target: "eqa.block",
      enableNational: true,
      enableProvincial: true,
    };
    const fields = [...(schema.fields || []), nextField];
    const sections = [...(schema.sections || [])];
    if (!sections.includes(sec)) sections.push(sec);
    setError(null);
    await persistSchema(template, { fields, sections });
  };

  const onInsertDeviceBlock = async (template: SurveyTemplate, section?: string) => {
    const schema = normalizeSchema(template.schema);
    if (!schemaHasHospitalIdentity(schema.fields)) {
      setError(CUSTOMER_BLOCK_PREREQ_MSG);
      return;
    }
    if ((schema.fields || []).some((f) => f.type === "device_block")) {
      setError("该模板已有设备列表块，每个模板只需一个");
      return;
    }
    const sec = (section || "设备").trim() || "设备";
    const key = ensureUniqueFieldKey(
      "devices",
      (schema.fields || []).map((f) => f.key),
    );
    const nextField: SurveyField = {
      key,
      label: "设备列表",
      section: sec,
      type: "device_block",
      target: "device.block",
    };
    const fields = [...(schema.fields || []), nextField];
    const sections = [...(schema.sections || [])];
    if (!sections.includes(sec)) sections.push(sec);
    setError(null);
    await persistSchema(template, { fields, sections });
  };

  return {
    onDeleteSpecialBlock,
    reorderDeviceSubField,
    toggleDeviceSubFieldRequired,
    onInsertEqaBlock,
    onInsertDeviceBlock,
  };
}

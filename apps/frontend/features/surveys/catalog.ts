import { apiFetch } from "@/lib/authorized-api";
import { type Schema } from "@/lib/api";

export type CollectableField = {
  code: string;
  domain: string;
  storageTarget: string;
  valueType: string;
  label: string;
  section: string;
  enumValues?: string[];
  optionsSource?: string;
  sortOrder?: number;
};

// Older imports used snake_case names. Keep this compatibility local to the adapter.
export type LegacyField = {
  storage_target?: string;
  value_type?: string;
  enum_values?: string[];
  options_source?: string;
  sort_order?: number;
};

export async function listCollectableFields(domain?: string) {
  const { data, error } = await apiFetch("ListCollectableFields", {
    omitAll: true,
    query: { domain: domain || undefined },
  });
  if (error) {
    return { error, items: [] as CollectableField[] };
  }
  return {
    items: (data?.items || []).map(
      (raw: Schema["CollectableFieldInfo"] & LegacyField): CollectableField => ({
        code: String(raw.code || ""),
        domain: String(raw.domain || ""),
        storageTarget: String(raw.storageTarget || raw.storage_target || ""),
        valueType: String(raw.valueType || raw.value_type || "text"),
        label: String(raw.label || ""),
        section: String(raw.section || ""),
        enumValues: Array.isArray(raw.enumValues)
          ? raw.enumValues.map(String)
          : Array.isArray(raw.enum_values)
            ? raw.enum_values.map(String)
            : [],
        optionsSource: raw.optionsSource || raw.options_source || undefined,
        sortOrder: Number(raw.sortOrder ?? raw.sort_order ?? 0),
      }),
    ),
  };
}

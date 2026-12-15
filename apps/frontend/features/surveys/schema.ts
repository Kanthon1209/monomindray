export interface SurveyField {
  key: string;
  label: string;
  section?: string;
  required?: boolean;
  type?: string;
  target?: string;
  /** 填写时下拉/联想数据源；未设置则纯手工录入 */
  optionsSource?: "assay_projects" | "hospitals";
  default?: string;
  locked?: boolean;
  options?: string[];
  itemLabel?: string;
  fields?: SurveyField[];
  /** EQA composite block: show national / provincial scopes */
  enableNational?: boolean;
  enableProvincial?: boolean;
  /** device_block: ordered list of collectable sub-field keys (e.g. brand, model) */
  subFieldOrder?: string[];
  /** device_block: short keys that are required on each device row; omit → defaults */
  subFieldRequired?: string[];
}

export type SurveySchema = {
  fields: SurveyField[];
  /** 分组顺序；可包含尚无字段的空组 */
  sections?: string[];
};

export function parseSchema(raw: any): SurveySchema {
  if (!raw) return { fields: [], sections: [] };
  if (typeof raw === "string") {
    try {
      return parseSchema(JSON.parse(raw));
    } catch {
      return { fields: [], sections: [] };
    }
  }
  const fields: SurveyField[] = Array.isArray(raw.fields) ? raw.fields : [];
  const sections = Array.isArray(raw.sections)
    ? raw.sections.filter((s: unknown) => typeof s === "string" && s.trim())
    : undefined;
  return { fields, sections };
}

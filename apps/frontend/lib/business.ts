import { request, type Schema } from "@/lib/api";
import { apiFetch } from "@/lib/authorized-api";
import { getAuthToken, readError } from "@/lib/auth";
import type { Hospital, ProvinceData } from "@/lib/types";

export interface Customer {
  id: string;
  hospitalId?: string;
  hospitalName?: string;
  name: string;
  title?: string;
  phone?: string;
  email?: string;
  remark?: string;
  createdAt?: string;
}

export interface Device {
  id: string;
  hospitalId: string;
  hospitalName?: string;
  brand?: string;
  category: string;
  assayLineCode?: string;
  model: string;
  serialNo?: string;
  status: string;
  installedAt?: string;
  enabledAt?: string;
  usageLocation?: string;
  remark?: string;
  serviceEvaluation?: string;
  reagentBrand?: string;
  monthlySampleVolume?: string;
  deptHead?: string;
  channelCsa?: string;
  itemCodes?: string[];
}

function mapHospital(raw: Schema["HospitalInfo"]): Hospital {
  return {
    id: String(raw.id),
    name: raw.name,
    province: raw.province,
    city: raw.city,
    district: raw.district || undefined,
    level: raw.level,
    type: raw.type,
    deviceCount: raw.deviceCount ?? 0,
    deviceModels: raw.deviceModels || [],
    deviceBrands: Array.isArray(raw.deviceBrands) ? raw.deviceBrands.map(String) : [],
    status: raw.status,
    address: raw.address || undefined,
    remark: raw.remark || undefined,
    customerCode: raw.customerCode || undefined,
    region: raw.region || undefined,
    branchOffice: raw.branchOffice || undefined,
    attributes: raw.attributes || undefined,
    metrics: raw.metrics || undefined,
    archive: (raw.archive || {}) as Hospital["archive"],
    assayNames: Array.isArray(raw.assayNames) ? raw.assayNames.map(String) : [],
    assayCategoryCodes: Array.isArray(raw.assayCategoryCodes)
      ? raw.assayCategoryCodes.map(String)
      : [],
  };
}

function mapCustomer(raw: Schema["CustomerInfo"]): Customer {
  return {
    id: String(raw.id),
    hospitalId: raw.hospitalId != null ? String(raw.hospitalId) : undefined,
    hospitalName: raw.hospitalName || undefined,
    name: raw.name,
    title: raw.title || undefined,
    phone: raw.phone || undefined,
    email: raw.email || undefined,
    remark: raw.remark || undefined,
    createdAt: raw.createdAt,
  };
}

function mapDevice(raw: Schema["DeviceInfo"]): Device {
  return {
    id: String(raw.id),
    hospitalId: String(raw.hospitalId),
    hospitalName: raw.hospitalName || undefined,
    brand: raw.brand || "迈瑞",
    category: raw.category,
    assayLineCode: raw.assayLineCode || undefined,
    model: raw.model,
    serialNo: raw.serialNo || undefined,
    status: raw.status,
    installedAt: raw.installedAt || undefined,
    enabledAt: raw.enabledAt || undefined,
    usageLocation: raw.usageLocation || undefined,
    remark: raw.remark || undefined,
    serviceEvaluation: raw.serviceEvaluation || undefined,
    reagentBrand: raw.reagentBrand || undefined,
    monthlySampleVolume: raw.monthlySampleVolume || undefined,
    deptHead: raw.deptHead || undefined,
    channelCsa: raw.channelCsa || undefined,
    itemCodes: Array.isArray(raw.itemCodes) ? raw.itemCodes.map(String) : [],
  };
}

export async function fetchDashboardHospitals(params: {
  region?: string;
  province?: string;
  city?: string;
  level?: string;
  type?: string;
  status?: string;
  deviceCategory?: string;
  deviceModel?: string;
  keyword?: string;
  assayCategory?: string;
}) {
  const { data, error } = await apiFetch("DashboardHospitals", {
    omitAll: true,
    query: {
      region: params.region,
      province: params.province,
      city: params.city,
      level: params.level,
      type: params.type,
      status: params.status,
      deviceCategory: params.deviceCategory,
      deviceModel: params.deviceModel,
      keyword: params.keyword,
      assayCategory: params.assayCategory,
    },
  });
  if (error) return { error, items: [] as Hospital[], total: 0 };
  return {
    items: (data?.items || []).map(mapHospital),
    total: data?.total || 0,
  };
}

export async function fetchProvinceStats(region?: string, assayCategory?: string) {
  const { data, error } = await apiFetch("DashboardProvinces", {
    omitAll: true,
    query: { region, assayCategory },
  });
  if (error) return { error, items: [] as ProvinceData[] };
  return { items: data?.items || [] };
}

export async function listHospitals(params: {
  keyword?: string;
  province?: string;
  status?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}) {
  const { data, error } = await apiFetch("ListHospitals", { omitAll: true, query: params });
  if (error) return { error, items: [] as Hospital[], total: 0 };
  return {
    items: (data?.items || []).map(mapHospital),
    total: data?.total || 0,
  };
}

export async function getHospital(id: string) {
  const { data, error } = await apiFetch("GetHospital", { path: { id } });
  if (error) return { error };
  return { hospital: mapHospital(data!.hospital) };
}

export type HospitalUpsertPayload = Schema["HospitalUpsertRequest"];

export async function createHospital(payload: HospitalUpsertPayload) {
  const { data, error } = await apiFetch("CreateHospital", { body: payload });
  if (error) return { error };
  return { hospital: mapHospital(data!.hospital) };
}

export async function updateHospital(id: string, payload: HospitalUpsertPayload) {
  const { data, error } = await apiFetch("UpdateHospital", { path: { id }, body: payload });
  if (error) return { error };
  return { hospital: mapHospital(data!.hospital) };
}

export async function deleteHospital(id: string) {
  return apiFetch("DeleteHospital", { path: { id } });
}

export async function listDevices(hospitalId: string) {
  const { data, error } = await apiFetch("ListDevices", { path: { id: hospitalId } });
  if (error) return { error, items: [] as Device[], total: 0 };
  return {
    items: (data?.items || []).map(mapDevice),
    total: data?.total ?? (data?.items || []).length,
  };
}

export async function listAllDevices(params?: {
  hospitalId?: number;
  brand?: string;
  category?: string;
  status?: string;
  keyword?: string;
  page?: number;
  pageSize?: number;
}) {
  const { data, error } = await apiFetch("ListAllDevices", {
    omitAll: true,
    query: {
      hospitalId: params?.hospitalId,
      brand: params?.brand,
      category: params?.category,
      status: params?.status,
      keyword: params?.keyword,
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 50,
    },
  });
  if (error) return { error, items: [] as Device[], total: 0 };
  return {
    items: (data?.items || []).map(mapDevice),
    total: data?.total || 0,
  };
}

export async function createDevice(hospitalId: string, payload: Schema["DeviceUpsertRequest"]) {
  const { data, error } = await apiFetch("CreateDevice", {
    path: { id: hospitalId },
    body: payload,
  });
  if (error) return { error };
  return { device: mapDevice(data!.device) };
}

export async function createDeviceGlobal(
  payload: Schema["DeviceUpsertRequest"] & { hospitalId: number; category: string },
) {
  const { data, error } = await apiFetch("CreateDeviceGlobal", { body: payload });
  if (error) return { error };
  return { device: mapDevice(data!.device) };
}

export async function updateDevice(
  id: string,
  payload: Schema["DeviceUpsertRequest"] & { category: string },
) {
  const { data, error } = await apiFetch("UpdateDevice", { path: { id }, body: payload });
  if (error) return { error };
  return { device: mapDevice(data!.device) };
}

export async function deleteDevice(id: string) {
  return apiFetch("DeleteDevice", { path: { id } });
}

export async function listCustomers(params: {
  keyword?: string;
  hospitalId?: string;
  page?: number;
  pageSize?: number;
}) {
  const { data, error } = await apiFetch("ListCustomers", { omitAll: true, query: params });
  if (error) return { error, items: [] as Customer[], total: 0 };
  return {
    items: (data?.items || []).map(mapCustomer),
    total: data?.total || 0,
  };
}

export async function createCustomer(payload: Schema["CustomerUpsertRequest"]) {
  const { data, error } = await apiFetch("CreateCustomer", { body: payload });
  if (error) return { error };
  return { customer: mapCustomer(data!.customer) };
}

export async function updateCustomer(id: string, payload: Schema["CustomerUpsertRequest"]) {
  const { data, error } = await apiFetch("UpdateCustomer", { path: { id }, body: payload });
  if (error) return { error };
  return { customer: mapCustomer(data!.customer) };
}

export async function deleteCustomer(id: string) {
  return apiFetch("DeleteCustomer", { path: { id } });
}

// ---- surveys ----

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

export interface SurveyTemplate {
  id: string;
  code: string;
  title: string;
  description?: string;
  schema: SurveySchema;
  version: number;
  status: string;
}

export interface CollectorProgressCampaign {
  campaignId: string;
  campaignTitle: string;
  campaignStatus?: string;
  assignedCount: number;
  submittedCount: number;
  pendingReviewCount: number;
  approvedCount: number;
  rejectedCount: number;
  inProgressCount: number;
  openSlotCount: number;
}

export interface CollectorProgressItem {
  userId: string;
  name: string;
  email?: string;
  assignedCount: number;
  submittedCount: number;
  pendingReviewCount: number;
  approvedCount: number;
  rejectedCount: number;
  inProgressCount: number;
  openSlotCount: number;
  campaigns: CollectorProgressCampaign[];
}

export interface CollectorProgressDetail {
  assignmentId: string;
  userId: string;
  name: string;
  email?: string;
  campaignId: string;
  campaignTitle: string;
  templateTitle?: string;
  hospitalName?: string;
  progress: string;
  submittedAt?: string;
  reviewStatus: string;
  reviewedAt?: string;
}

export interface SurveyCampaign {
  id: string;
  templateId: string;
  templateCode?: string;
  templateTitle?: string;
  title: string;
  description?: string;
  dueAt?: string;
  status: string;
  defaults?: Record<string, string>;
  lockedKeys?: string[];
  /** hospital = pin hospitals; collector_open = assignee picks hospital, multi-fill */
  distributionMode?: "hospital" | "collector_open" | string;
  assignmentCount: number;
  /** Submissions already approved for this campaign. */
  approvedCount: number;
  /** Submissions waiting for review (status=submitted). */
  pendingReviewCount: number;
  /** Submissions already rejected for this campaign. */
  rejectedCount: number;
  /** collector_open leftover empty todos spawned after a completed submit. */
  openSlotCount: number;
  /** Derived list badge: active | pending_review | approved | rejected | closed | draft */
  progressStatus?: string;
  createdAt?: string;
  /** Distinct collector names for this campaign's assignments. */
  assigneeNames?: string[];
  assignments?: {
    id: string;
    assigneeId: string;
    assigneeName?: string;
    assigneeEmail?: string;
    status: string;
    submissionId?: string;
    submissionStatus?: string;
  }[];
}

export interface SurveyAssignment {
  id: string;
  campaignId: string;
  campaignTitle?: string;
  campaignStatus?: string;
  dueAt?: string;
  status: string;
  hospitalId?: string;
  hospitalName?: string;
  /** True when assignment does not pin a hospital (collector picks via typeahead). */
  hospitalOpen?: boolean;
  templateId: string;
  templateCode?: string;
  templateTitle?: string;
  schema?: SurveySchema;
  submissionId?: string;
  submissionStatus?: string;
  answers?: Record<string, any>;
  lockedKeys?: string[];
  reviewNote?: string;
}

export interface SurveySubmission {
  id: string;
  assignmentId: string;
  campaignTitle?: string;
  assigneeName?: string;
  assigneeEmail?: string;
  collectorName?: string;
  hospitalId?: string;
  /** Bound hospital display name from assignment/hospital master. */
  hospitalName?: string;
  answers: Record<string, any>;
  /** Template schema snapshot when API provides it (for review labels). */
  schema?: SurveySchema;
  status: string;
  submittedAt?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

function parseSchema(raw: any): SurveySchema {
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

function mapTemplate(raw: Schema["SurveyTemplateInfo"]): SurveyTemplate {
  return {
    id: String(raw.id),
    code: raw.code,
    title: raw.title,
    description: raw.description || undefined,
    schema: parseSchema(raw.schema),
    version: raw.version ?? 1,
    status: raw.status,
  };
}

function mapCampaign(raw: Schema["SurveyCampaignInfo"]): SurveyCampaign {
  return {
    id: String(raw.id),
    templateId: String(raw.templateId),
    templateCode: raw.templateCode || undefined,
    templateTitle: raw.templateTitle || undefined,
    title: raw.title,
    description: raw.description || undefined,
    dueAt: raw.dueAt || undefined,
    status: raw.status,
    defaults: raw.defaults || undefined,
    lockedKeys: Array.isArray(raw.lockedKeys) ? raw.lockedKeys : undefined,
    distributionMode: raw.distributionMode || "hospital",
    assignmentCount: raw.assignmentCount ?? 0,
    approvedCount: raw.approvedCount ?? 0,
    pendingReviewCount: raw.pendingReviewCount ?? 0,
    rejectedCount: raw.rejectedCount ?? 0,
    openSlotCount: raw.openSlotCount ?? 0,
    progressStatus: raw.progressStatus || undefined,
    createdAt: raw.createdAt || undefined,
    assigneeNames: Array.isArray(raw.assigneeNames)
      ? raw.assigneeNames.filter((n: unknown) => typeof n === "string" && n.trim())
      : undefined,
    assignments: (raw.assignments || []).map((a) => ({
      id: String(a.id),
      assigneeId: String(a.assigneeId),
      assigneeName: a.assigneeName || undefined,
      assigneeEmail: a.assigneeEmail || undefined,
      status: a.status,
      submissionId: a.submissionId != null ? String(a.submissionId) : undefined,
      submissionStatus: a.submissionStatus || undefined,
    })),
  };
}

function mapAssignment(raw: Schema["SurveyAssignmentInfo"]): SurveyAssignment {
  const hospitalId = raw.hospitalId != null ? String(raw.hospitalId) : undefined;
  const hospitalOpen =
    raw.hospitalOpen === true || hospitalId == null || hospitalId === "" || hospitalId === "0";
  return {
    id: String(raw.id),
    campaignId: String(raw.campaignId),
    campaignTitle: raw.campaignTitle || undefined,
    campaignStatus: raw.campaignStatus || undefined,
    dueAt: raw.dueAt || undefined,
    status: raw.status,
    hospitalId,
    hospitalName: raw.hospitalName || undefined,
    hospitalOpen,
    templateId: String(raw.templateId),
    templateCode: raw.templateCode || undefined,
    templateTitle: raw.templateTitle || undefined,
    schema: parseSchema(raw.schema),
    submissionId: raw.submissionId != null ? String(raw.submissionId) : undefined,
    submissionStatus: raw.submissionStatus || undefined,
    answers: raw.answers || {},
    lockedKeys: Array.isArray(raw.lockedKeys) ? raw.lockedKeys : undefined,
    reviewNote: raw.reviewNote || undefined,
  };
}

function mapSubmission(raw: Schema["SurveySubmissionInfo"]): SurveySubmission {
  return {
    id: String(raw.id),
    assignmentId: String(raw.assignmentId),
    campaignTitle: raw.campaignTitle || undefined,
    assigneeName: raw.assigneeName || undefined,
    assigneeEmail: raw.assigneeEmail || undefined,
    collectorName: raw.collectorName || undefined,
    hospitalId: raw.hospitalId != null ? String(raw.hospitalId) : undefined,
    hospitalName: raw.hospitalName || undefined,
    answers: raw.answers || {},
    schema: raw.schema ? parseSchema(raw.schema) : undefined,
    status: raw.status,
    submittedAt: raw.submittedAt || undefined,
    reviewedAt: raw.reviewedAt || undefined,
    reviewNote: raw.reviewNote || undefined,
  };
}

export async function listSurveyTemplates() {
  const { data, error } = await apiFetch("ListSurveyTemplates", {});
  if (error) return { error, items: [] as SurveyTemplate[] };
  return { items: (data?.items || []).map(mapTemplate) };
}

export async function createSurveyTemplate(
  payload: Omit<Schema["CreateSurveyTemplateRequest"], "schema"> & { schema?: SurveySchema },
) {
  const { data, error } = await apiFetch("CreateSurveyTemplate", { body: payload });
  if (error) return { error };
  return { template: mapTemplate(data!.template) };
}

export async function updateSurveyTemplate(
  id: string,
  payload: Omit<Schema["UpdateSurveyTemplateRequest"], "schema"> & { schema: SurveySchema },
) {
  const { data, error } = await apiFetch("UpdateSurveyTemplate", { path: { id }, body: payload });
  if (error) return { error };
  return { template: mapTemplate(data!.template) };
}

/** Soft-delete (archive). If active campaigns reference the template, returns needsForce. */
export async function deleteSurveyTemplate(id: string, force = false) {
  const token = getAuthToken();
  if (!token) return { error: "未登录", needsForce: false as const };
  try {
    const resp = await request("DeleteSurveyTemplate", {
      path: { id },
      query: { force: force ? "1" : undefined },
      token,
    });
    if (resp.status === 409) {
      return { error: await readError(resp), needsForce: true as const };
    }
    if (!resp.ok) {
      return { error: await readError(resp), needsForce: false as const };
    }
    const data = await resp.json();
    return { template: mapTemplate(data.template), needsForce: false as const };
  } catch {
    return { error: "网络错误，请检查服务是否启动", needsForce: false as const };
  }
}

export async function listSurveyCampaigns(params?: { status?: string }) {
  const pageSize = 100;
  const items: SurveyCampaign[] = [];
  let total = 0;
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await apiFetch("ListSurveyCampaigns", {
      omitAll: true,
      query: { status: params?.status, page, pageSize },
    });
    if (error) return { error, items: [] as SurveyCampaign[], total: 0 };
    const batch = (data?.items || []).map(mapCampaign);
    total = data?.total || 0;
    items.push(...batch);
    if (batch.length === 0 || items.length >= total) break;
  }
  return { items, total };
}

export async function getSurveyCampaign(id: string) {
  const { data, error } = await apiFetch("GetSurveyCampaign", { path: { id } });
  if (error) return { error };
  return { campaign: mapCampaign(data!.campaign) };
}

export async function createSurveyCampaign(
  payload: Schema["CreateSurveyCampaignRequest"] & {
    distributionMode?: "hospital" | "collector_open";
  },
) {
  const mode = payload.distributionMode || "hospital";
  const body: Schema["CreateSurveyCampaignRequest"] = {
    templateId: payload.templateId,
    title: payload.title,
    distributionMode: mode,
  };
  if (payload.assigneeId) body.assigneeId = payload.assigneeId;
  if (payload.assigneeIds && payload.assigneeIds.length > 0) {
    body.assigneeIds = payload.assigneeIds;
  }
  if (mode === "hospital") {
    body.hospitalIds = payload.hospitalIds || [];
  }
  if (payload.description) body.description = payload.description;
  if (payload.dueAt) body.dueAt = payload.dueAt;
  if (payload.defaults && Object.keys(payload.defaults).length > 0) {
    body.defaults = payload.defaults;
  }
  if (payload.lockedKeys && payload.lockedKeys.length > 0) {
    body.lockedKeys = payload.lockedKeys;
  }
  const { data, error } = await apiFetch("CreateSurveyCampaign", { body });
  if (error) return { error };
  return { campaign: mapCampaign(data!.campaign) };
}

export async function closeSurveyCampaign(id: string) {
  const { data, error } = await apiFetch("CloseSurveyCampaign", { path: { id } });
  if (error) return { error };
  return { campaign: mapCampaign(data!.campaign) };
}

export async function deleteSurveyCampaign(id: string) {
  const { error } = await apiFetch("DeleteSurveyCampaign", { path: { id } });
  if (error) return { error };
  return { ok: true as const };
}

export async function listCollectorProgress() {
  const { data, error } = await apiFetch("ListCollectorProgress", {});
  if (error) return { error, items: [] as CollectorProgressItem[] };
  return { items: (data?.items || []).map(mapCollectorProgress) };
}

export async function listCollectorProgressExport() {
  const { data, error } = await apiFetch("ListCollectorProgressExport", {});
  if (error) {
    return {
      error,
      items: [] as CollectorProgressItem[],
      details: [] as CollectorProgressDetail[],
    };
  }
  return {
    items: (data?.items || []).map(mapCollectorProgress),
    details: (data?.details || []).map(mapCollectorProgressDetail),
  };
}

function mapCollectorProgressDetail(
  raw: Schema["CollectorProgressDetail"],
): CollectorProgressDetail {
  return {
    assignmentId: String(raw.assignmentId),
    userId: String(raw.userId),
    name: raw.name || raw.email || "未知",
    email: raw.email || undefined,
    campaignId: String(raw.campaignId),
    campaignTitle: raw.campaignTitle || "",
    templateTitle: raw.templateTitle || undefined,
    hospitalName: raw.hospitalName || undefined,
    progress: raw.progress || "未提交",
    submittedAt: raw.submittedAt || undefined,
    reviewStatus: raw.reviewStatus || "—",
    reviewedAt: raw.reviewedAt || undefined,
  };
}

function mapCollectorProgress(raw: Schema["CollectorProgressItem"]): CollectorProgressItem {
  const mapCampaign = (c: Schema["CollectorProgressCampaign"]): CollectorProgressCampaign => ({
    campaignId: String(c.campaignId),
    campaignTitle: c.campaignTitle || "",
    campaignStatus: c.campaignStatus || undefined,
    assignedCount: c.assignedCount ?? 0,
    submittedCount: c.submittedCount ?? 0,
    pendingReviewCount: c.pendingReviewCount ?? 0,
    approvedCount: c.approvedCount ?? 0,
    rejectedCount: c.rejectedCount ?? 0,
    inProgressCount: c.inProgressCount ?? 0,
    openSlotCount: c.openSlotCount ?? 0,
  });
  return {
    userId: String(raw.userId),
    name: raw.name || raw.email || "未知",
    email: raw.email || undefined,
    assignedCount: raw.assignedCount ?? 0,
    submittedCount: raw.submittedCount ?? 0,
    pendingReviewCount: raw.pendingReviewCount ?? 0,
    approvedCount: raw.approvedCount ?? 0,
    rejectedCount: raw.rejectedCount ?? 0,
    inProgressCount: raw.inProgressCount ?? 0,
    openSlotCount: raw.openSlotCount ?? 0,
    campaigns: Array.isArray(raw.campaigns) ? raw.campaigns.map(mapCampaign) : [],
  };
}

export async function listMySurveyAssignments(params?: { status?: string }) {
  const { data, error } = await apiFetch("ListMySurveyAssignments", {
    omitAll: true,
    query: { status: params?.status, page: 1, pageSize: 100 },
  });
  if (error) return { error, items: [] as SurveyAssignment[], total: 0 };
  return {
    items: (data?.items || []).map(mapAssignment),
    total: data?.total || 0,
  };
}

export async function getMySurveyAssignment(id: string) {
  const { data, error } = await apiFetch("GetMySurveyAssignment", { path: { id } });
  if (error) return { error };
  return { assignment: mapAssignment(data!.assignment) };
}

export async function saveSurveyDraft(id: string, payload: Schema["SaveSurveyAnswersRequest"]) {
  const { data, error } = await apiFetch("SaveSurveyDraft", { path: { id }, body: payload });
  if (error) return { error };
  return { submission: mapSubmission(data!.submission) };
}

export async function submitSurveyAssignment(
  id: string,
  payload: Schema["SaveSurveyAnswersRequest"],
) {
  const { data, error } = await apiFetch("SubmitSurveyAssignment", { path: { id }, body: payload });
  if (error) return { error };
  return {
    submission: mapSubmission(data!.submission),
    nextAssignmentId: data?.nextAssignmentId != null ? String(data.nextAssignmentId) : undefined,
  };
}

export async function listSurveySubmissions(params?: {
  status?: string;
  page?: number;
  pageSize?: number;
}) {
  const { data, error } = await apiFetch("ListSurveySubmissions", {
    omitAll: true,
    query: {
      status: params?.status ?? "submitted",
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 100,
    },
  });
  if (error) return { error, items: [] as SurveySubmission[], total: 0 };
  return {
    items: (data?.items || []).map(mapSubmission),
    total: data?.total || 0,
  };
}

export async function updateSurveySubmissionAnswers(
  id: string,
  payload: Schema["SaveSurveyAnswersRequest"],
) {
  const { data, error } = await apiFetch("UpdateSurveySubmissionAnswers", {
    path: { id },
    body: payload,
  });
  if (error) return { error };
  return { submission: mapSubmission(data!.submission) };
}

export type ApprovePreviewChange = Schema["ApprovePreviewChange"];

export type ApproveSurveyPreview = Schema["ApproveSurveyPreviewResponse"];

export async function previewApproveSurveySubmission(
  id: string,
  opts?: Schema["ReviewSurveySubmissionRequest"],
) {
  const body: Schema["ReviewSurveySubmissionRequest"] = { note: opts?.note || "" };
  if (opts?.answers) body.answers = opts.answers;
  if (opts?.hospitalId != null) body.hospitalId = opts.hospitalId;
  const { data, error } = await apiFetch("PreviewApproveSurveySubmission", { path: { id }, body });
  if (error) return { error };
  return {
    preview: {
      action: data?.action || "",
      requiresConfirm: !!data?.requiresConfirm,
      message: data?.message || "",
      hospital: data?.hospital || { name: "" },
      changes: Array.isArray(data?.changes) ? data!.changes : [],
    } satisfies ApproveSurveyPreview,
  };
}

export async function approveSurveySubmission(
  id: string,
  opts?: Schema["ReviewSurveySubmissionRequest"],
) {
  const body: Schema["ReviewSurveySubmissionRequest"] = { note: opts?.note || "" };
  if (opts?.answers) body.answers = opts.answers;
  if (opts?.hospitalId != null) body.hospitalId = opts.hospitalId;
  const { data, error } = await apiFetch("ApproveSurveySubmission", { path: { id }, body });
  if (error) return { error };
  return { submission: mapSubmission(data!.submission) };
}

export async function rejectSurveySubmission(id: string, note: string) {
  const { data, error } = await apiFetch("RejectSurveySubmission", {
    path: { id },
    body: { note },
  });
  if (error) return { error };
  return { submission: mapSubmission(data!.submission) };
}

export async function unapproveSurveySubmission(id: string) {
  const { data, error } = await apiFetch("UnapproveSurveySubmission", { path: { id } });
  if (error) return { error };
  return {
    submission: data?.submission ? mapSubmission(data.submission) : undefined,
    publishRollback: data?.publishRollback || "",
    message: data?.message || "",
  };
}

// ---- assay projects (检测项目字典) ----

export type AssayOwnership = "own" | "competitor";

export interface AssayProject {
  id: string;
  code?: string;
  name: string;
  parentCode?: string;
  kind?: "line" | "category" | "item" | string;
  sortOrder?: number;
  lineCategory?: string;
  company?: string;
  aliases: string[];
  ownership: AssayOwnership;
  status: string;
  usageCount: number;
  createdAt?: string;
  updatedAt?: string;
}

function mapAssayProject(raw: Schema["AssayProjectInfo"]): AssayProject {
  return {
    id: String(raw.id),
    code: raw.code || undefined,
    name: raw.name,
    parentCode: raw.parentCode || undefined,
    kind: raw.kind || undefined,
    sortOrder: raw.sortOrder ?? 0,
    lineCategory: raw.lineCategory || undefined,
    company: raw.company || undefined,
    aliases: Array.isArray(raw.aliases) ? raw.aliases : [],
    ownership: raw.ownership === "own" ? "own" : "competitor",
    status: raw.status || "active",
    usageCount: raw.usageCount ?? 0,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export async function listAssayProjects(params?: {
  keyword?: string;
  company?: string;
  line?: string;
  status?: string;
  ownership?: string;
  kind?: string;
  page?: number;
  pageSize?: number;
}) {
  const { data, error } = await apiFetch("ListAssayProjects", {
    omitAll: true,
    query: {
      keyword: params?.keyword,
      company: params?.company,
      line: params?.line,
      status: params?.status,
      ownership: params?.ownership,
      kind: params?.kind,
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 100,
    },
  });
  if (error) {
    return { error, items: [] as AssayProject[], total: 0, companies: [] as string[] };
  }
  return {
    items: (data?.items || []).map(mapAssayProject),
    total: data?.total || 0,
    companies: data?.companies || [],
  };
}

export async function createAssayProject(payload: Schema["AssayProjectUpsertRequest"]) {
  const { data, error } = await apiFetch("CreateAssayProject", { body: payload });
  if (error) return { error };
  return { project: mapAssayProject(data!.project) };
}

export async function updateAssayProject(id: string, payload: Schema["AssayProjectUpsertRequest"]) {
  const { data, error } = await apiFetch("UpdateAssayProject", { path: { id }, body: payload });
  if (error) return { error };
  return { project: mapAssayProject(data!.project) };
}

export async function deleteAssayProject(id: string) {
  return apiFetch("DeleteAssayProject", { path: { id } });
}

export async function listAssayProjectOptions() {
  const { data, error } = await apiFetch("ListAssayProjectOptions", {});
  if (error) {
    return {
      error,
      items: [] as { id: string; name: string; company?: string; ownership: string }[],
    };
  }
  return {
    items: (data?.items || []).map((raw) => ({
      id: String(raw.id),
      name: String(raw.name || ""),
      company: raw.company || undefined,
      ownership: raw.ownership === "own" ? "own" : "competitor",
    })),
  };
}

export type AssayTreeNode = Schema["AssayTreeNode"];

export async function fetchAssayTree() {
  const { data, error } = await apiFetch("ListAssayTree", {});
  if (error) {
    return { error, items: [] as AssayTreeNode[] };
  }
  return { items: data?.items || [] };
}

export type HospitalAssayItem = Schema["HospitalAssayItem"];
export type HospitalAssayCategory = Schema["HospitalAssayCategory"];

export type HospitalAssayCompetitorDevice = Schema["HospitalAssayCompetitorDevice"];

export type HospitalAssayCompetitorCategory = Schema["HospitalAssayCompetitorCategory"];

export async function fetchHospitalAssays(hospitalId: string) {
  const { data, error } = await apiFetch("ListHospitalAssays", { path: { id: hospitalId } });
  if (error) {
    return {
      error,
      codes: [] as string[],
      names: [] as string[],
      categories: [] as HospitalAssayCategory[],
      competitors: [] as HospitalAssayCompetitorCategory[],
      mindrayLines: [] as string[],
    };
  }
  return {
    codes: data?.codes || [],
    names: data?.names || [],
    categories: data?.categories || [],
    competitors: data?.competitors || [],
    mindrayLines: (data?.mindrayLines || []) as string[],
  };
}

export async function replaceHospitalAssays(hospitalId: string, codes: string[], source?: string) {
  const { data, error } = await apiFetch("ReplaceHospitalAssays", {
    path: { id: hospitalId },
    body: { codes, source: source || "own" },
  });
  if (error) return { error, codes: [] as string[] };
  return { codes: data?.codes || [] };
}

export type HospitalSearchOption = {
  id: string;
  name: string;
  province?: string;
  city?: string;
  district?: string;
  level?: string;
  type?: string;
};

/** Collector-safe hospital name typeahead (JWT shared route). */
export async function searchHospitalsForSurvey(keyword: string, limit = 40) {
  const { data, error } = await apiFetch("SearchHospitals", {
    omitAll: true,
    query: { keyword: keyword.trim() || undefined, limit },
  });
  if (error) {
    return { error, items: [] as HospitalSearchOption[] };
  }
  return {
    items: (data?.items || []).map((raw) => ({
      id: String(raw.id),
      name: String(raw.name || ""),
      province: raw.province || undefined,
      city: raw.city || undefined,
      district: raw.district || undefined,
      level: raw.level || undefined,
      type: raw.type || undefined,
    })),
  };
}

export type SurveyHospitalPrefillResult = {
  matched: boolean;
  ambiguous?: boolean;
  hospitalId?: number;
  matches: HospitalSearchOption[];
  answers: Record<string, any>;
  error?: string;
};

/** Collector-safe, schema-filtered prefill for an existing hospital on a survey assignment. */
export async function fetchSurveyHospitalPrefill(
  assignmentId: string,
  params: {
    hospitalId?: number;
    name?: string;
    province?: string;
    city?: string;
  },
): Promise<SurveyHospitalPrefillResult> {
  const { data, error } = await apiFetch("HospitalPrefill", {
    path: { id: assignmentId },
    omitAll: true,
    query: {
      hospitalId: params.hospitalId,
      name: params.name,
      province: params.province,
      city: params.city,
    },
  });
  if (error) {
    return { error, matched: false, matches: [], answers: {} };
  }
  return {
    matched: !!data?.matched,
    ambiguous: !!data?.ambiguous,
    hospitalId: data?.hospitalId ? Number(data.hospitalId) : undefined,
    matches: (data?.matches || []).map((raw) => ({
      id: String(raw.id),
      name: String(raw.name || ""),
      province: raw.province || undefined,
      city: raw.city || undefined,
      district: raw.district || undefined,
      level: raw.level || undefined,
      type: raw.type || undefined,
    })),
    answers: data?.answers && typeof data.answers === "object" ? data.answers : {},
  };
}

/** Device brand typeahead: DISTINCT devices.brand + seed commons (JWT shared). */
export async function fetchDeviceBrandSuggestions(q = "", limit = 40) {
  const { data, error } = await apiFetch("SuggestDeviceBrands", {
    omitAll: true,
    query: { q: q.trim() || undefined, limit },
  });
  if (error) {
    return { error, items: [] as string[] };
  }
  return {
    items: (data?.items || []).map((s) => String(s || "").trim()).filter(Boolean),
  };
}

// ---- collectable fields catalog ----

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
type LegacyField = {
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

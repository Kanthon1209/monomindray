import { type Schema } from "@/lib/api";
import { type Hospital, type ProvinceData } from "@/lib/types";
import { apiFetch } from "@/lib/authorized-api";

export function mapHospital(raw: Schema["HospitalInfo"]): Hospital {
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

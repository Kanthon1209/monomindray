import { type Schema } from "@/lib/api";
import { apiFetch } from "@/lib/authorized-api";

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

export function mapDevice(raw: Schema["DeviceInfo"]): Device {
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

import { type Schema } from "@/lib/api";
import { apiFetch } from "@/lib/authorized-api";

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

export function mapCustomer(raw: Schema["CustomerInfo"]): Customer {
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

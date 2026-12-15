import { apiFetch } from "@/lib/authorized-api";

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

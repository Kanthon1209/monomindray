// Compile-only regression tests. No requests run.
import type { ApiOperation, ApiResult, RequestOptions } from "@/lib/api";

type Assert<T extends true> = T;
type Accepts<K extends ApiOperation, T> =
  T extends RequestOptions<K> ? true : false;

export type ContractChecks = [
  Assert<Accepts<"GetHospital", { path: { id: string } }>>,
  Assert<Accepts<"CreateCustomer", { body: { name: string; hospitalId: null } }>>,
  Assert<Accepts<"ApproveSurveySubmission", { path: { id: number } }>>,
  Assert<Accepts<"Login", Record<never, never>> extends false ? true : false>,
  Assert<Accepts<"GetHospital", Record<never, never>> extends false ? true : false>,
  Assert<Accepts<"CreateDeviceGlobal", { body: { brand: string } }> extends false ? true : false>,
  Assert<Accepts<"ValidatePasswordReset", Record<never, never>> extends false ? true : false>,
  Assert<ApiResult<"DeleteAssayProject"> extends void ? true : false>,
  Assert<ApiResult<"GetHospital">["hospital"]["id"] extends number ? true : false>,
];

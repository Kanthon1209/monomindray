"use client";

import { request, type Schema } from "@/lib/api";

import { getAuthToken, readError } from "@/lib/auth";

export type PasswordResetStatus = "pending" | "approved" | "rejected" | "used" | "expired" | string;

export type PasswordResetItem = Schema["PasswordResetInfo"];

export async function requestPasswordReset(email: string) {
  const resp = await request("RequestPasswordReset", { body: { email } });
  if (!resp.ok) return { ok: false as const, error: await readError(resp) };
  const data = await resp.json();
  return { ok: true as const, message: (data.message as string) || "申请已提交" };
}

export async function validatePasswordResetToken(token: string) {
  const resp = await request("ValidatePasswordReset", { query: { token } });
  if (!resp.ok) return { valid: false, msg: await readError(resp) };
  const data = await resp.json();
  return {
    valid: Boolean(data.valid),
    email: (data.email as string) || "",
    msg: (data.msg as string) || "",
  };
}

export async function confirmPasswordReset(token: string, password: string) {
  const resp = await request("ConfirmPasswordReset", { body: { token, password } });
  if (!resp.ok) return { ok: false as const, error: await readError(resp) };
  const data = await resp.json();
  return { ok: true as const, message: (data.message as string) || "密码已更新" };
}

export async function listPasswordResetRequests(params: {
  status?: string;
  page?: number;
  pageSize?: number;
}) {
  const token = getAuthToken();
  if (!token)
    return { ok: false as const, error: "未登录", total: 0, items: [] as PasswordResetItem[] };
  const resp = await request("ListPasswordResetRequests", {
    query: { status: params.status, page: params.page || 1, pageSize: params.pageSize || 50 },
    token,
  });
  if (!resp.ok) {
    return {
      ok: false as const,
      error: await readError(resp),
      total: 0,
      items: [] as PasswordResetItem[],
    };
  }
  const data = await resp.json();
  return {
    ok: true as const,
    total: Number(data.total) || 0,
    items: Array.isArray(data.items) ? data.items : [],
  };
}

export async function reviewPasswordReset(
  id: number,
  action: "approve" | "reject",
  reason?: string,
) {
  const token = getAuthToken();
  if (!token) return { ok: false as const, error: "未登录" };
  const resp = await request(
    action === "approve" ? "ApprovePasswordReset" : "RejectPasswordReset",
    { path: { id }, token, body: action === "reject" ? { reason: reason || "" } : {} },
  );
  if (!resp.ok) return { ok: false as const, error: await readError(resp) };
  const data = await resp.json();
  return { ok: true as const, item: data.item };
}

export function buildResetLink(resetPath: string) {
  if (typeof window === "undefined") return resetPath;
  return `${window.location.origin}${resetPath.startsWith("/") ? "" : "/"}${resetPath}`;
}

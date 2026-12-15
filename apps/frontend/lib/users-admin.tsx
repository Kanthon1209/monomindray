"use client";

import { request, type Schema } from "@/lib/api";

import { useCallback, useEffect, useState } from "react";

import { getAuthToken, mapUser, readError, type User } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";

export type StatusFilter = "all" | "pending" | "approved" | "rejected";

export function statusBadge(status?: string) {
  switch (status) {
    case "used":
      return <Badge variant="outline">已使用</Badge>;
    case "expired":
      return <Badge variant="outline">已过期</Badge>;
    case "approved":
      return <Badge variant="success">已通过</Badge>;
    case "rejected":
      return <Badge variant="destructive">已拒绝</Badge>;
    case "pending":
      return <Badge variant="warning">待审核</Badge>;
    default:
      return <Badge variant="outline">{status || "-"}</Badge>;
  }
}

export function formatTime(value?: string) {
  if (!value) return "-";
  try {
    return new Date(value).toLocaleString("zh-CN");
  } catch {
    return value;
  }
}

/** Zero-padded YYYY/MM/DD HH:mm:ss for monospaced, column-aligned timestamps. */
export function formatAlignedDateTime(value?: string) {
  if (!value) return "-";
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  } catch {
    return value;
  }
}

export function roleLabel(role?: string) {
  return role === "admin" ? "管理员" : "采集员";
}

export function useAdminUsers(status: StatusFilter, enabled: boolean) {
  const [items, setItems] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (!enabled) return;
    const token = getAuthToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const users: User[] = [];
      for (let page = 1; ; page++) {
        const resp = await request("ListUsers", {
          query: { status: status === "all" ? undefined : status, page, pageSize: 100 },
          token,
        });
        if (!resp.ok) {
          setError(await readError(resp));
          setItems([]);
          setTotal(0);
          return;
        }
        const data = await resp.json();
        users.push(...(data.items || []).map(mapUser));
        if (!data.items?.length || users.length >= data.total) break;
      }
      setItems(users);
      setTotal(users.length);
    } catch {
      setError("加载用户列表失败");
    } finally {
      setLoading(false);
    }
  }, [status, enabled]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const review = async (id: string, action: "approve" | "reject") => {
    const token = getAuthToken();
    if (!token) return;
    setActingId(id);
    setError(null);
    try {
      const resp = await request(action === "approve" ? "ApproveUser" : "RejectUser", {
        path: { id },
        token,
      });
      if (!resp.ok) {
        setError(await readError(resp));
        return;
      }
      await loadUsers();
    } catch {
      setError("操作失败，请重试");
    } finally {
      setActingId(null);
    }
  };

  const updateUser = async (
    id: string,
    payload: Schema["AdminUpdateUserRequest"],
  ): Promise<string | null> => {
    const token = getAuthToken();
    if (!token) return "未登录";
    setActingId(id);
    try {
      const resp = await request("AdminUpdateUser", { path: { id }, token, body: payload });
      if (!resp.ok) return await readError(resp);
      await loadUsers();
      return null;
    } catch {
      return "保存失败，请重试";
    } finally {
      setActingId(null);
    }
  };

  const deleteUser = async (id: string): Promise<string | null> => {
    const token = getAuthToken();
    if (!token) return "未登录";
    setActingId(id);
    try {
      const resp = await request("AdminDeleteUser", { path: { id }, token });
      if (!resp.ok) return await readError(resp);
      await loadUsers();
      return null;
    } catch {
      return "删除失败，请重试";
    } finally {
      setActingId(null);
    }
  };

  return {
    updateUser,
    deleteUser,
    items,
    total,
    loading,
    actingId,
    error,
    loadUsers,
    review,
  };
}

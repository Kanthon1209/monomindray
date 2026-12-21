"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/authorized-api";
import type { Schema } from "@/lib/api";

type Preferences = Schema["DisplayPreferencesResponse"];
type Setting = keyof Preferences;
type DisplayState = {
  preferences?: Preferences;
  saving?: Setting;
  error?: string;
  refresh: () => void;
  update: (key: Setting, enabled: boolean) => Promise<void>;
};

const DisplayContext = createContext<DisplayState | null>(null);

export function DisplayPreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>();
  const [saving, setSaving] = useState<Setting>();
  const [error, setError] = useState("");
  const revision = useRef(0);
  const writing = useRef(false);

  const refresh = useCallback(async () => {
    if (writing.current) return;
    const current = ++revision.current;
    const { data, status } = await apiFetch("GetDisplayPreferences", {});
    if (current !== revision.current) return;
    if (data || status === 401 || status === 403) setPreferences(data);
    setError(data ? "" : "无法同步显示设置");
  }, []);

  useEffect(() => {
    const sync = () => {
      if (!document.hidden) void refresh();
    };
    void refresh();
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    const timer = window.setInterval(sync, 60_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [refresh]);

  async function update(key: Setting, enabled: boolean) {
    if (!preferences || writing.current) return;
    writing.current = true;
    revision.current++;
    setSaving(key);
    setError("");
    const { data, status } = await apiFetch("UpdateDisplayPreferences", { body: { [key]: enabled } });
    writing.current = false;
    setSaving(undefined);
    if (data || status === 401 || status === 403) setPreferences(data);
    if (!data) setError("保存失败，请重试");
  }

  return (
    <DisplayContext.Provider value={{ preferences, saving, error, refresh, update }}>
      {children}
    </DisplayContext.Provider>
  );
}

export function useDisplayPreferences() {
  return useContext(DisplayContext);
}

export function useShowUnsetStageCustomers() {
  return useDisplayPreferences()?.preferences?.showUnsetStageCustomers ?? false;
}

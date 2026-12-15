"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ListTree,
  Search,
  ChevronDown,
  ChevronRight,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";

import {
  createEqaField,
  deleteEqaField,
  fetchEqaFields,
  updateEqaField,
  type EqaFieldNode,
} from "@/features/eqa/api";

import { Button } from "@/components/ui/button";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { SubjectDialog, type FormState } from "./SubjectDialog";
import { Input } from "@/components/ui/input";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const emptyForm = (valueType: FormState["valueType"] = "boolean", parentCode = ""): FormState => ({
  name: "",
  code: "",
  valueType,
  parentCode,
  sortOrder: "0",
});

export function EqaSubjectTreeAdmin() {
  const confirmDlg = useConfirmDialog();
  const [group, setGroup] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<EqaFieldNode[]>([]);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [keyword, setKeyword] = useState("");
  const [form, setForm] = useState<FormState>(emptyForm("boolean", "scope.national"));
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const f = await fetchEqaFields();
    if (f.error) {
      setError(f.error);
      setFields([]);
    } else {
      const items = f.data?.items || [];
      setGroup((prev) => (items.some((g) => g.code === prev) ? prev : "all"));
      setFields(items);
      const open: Record<string, boolean> = {};
      for (const g of items) open[g.code] = true;
      setOpenGroups((prev) => ({ ...open, ...prev }));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const flatFields = useMemo(() => {
    const out: EqaFieldNode[] = [];
    const walk = (nodes: EqaFieldNode[]) => {
      for (const n of nodes || []) {
        out.push(n);
        if (n.children?.length) walk(n.children);
      }
    };
    walk(fields);
    return out;
  }, [fields]);

  const groups = useMemo(
    () => fields.filter((n) => n.valueType === "group" || !n.parentCode),
    [fields],
  );

  const subjectCount = flatFields.filter((n) => n.valueType !== "group").length;

  const closeDialog = (open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      setEditingCode(null);
      setForm(emptyForm("boolean", "scope.national"));
      setFieldError(null);
    }
  };

  const openCreate = (valueType: FormState["valueType"] = "boolean", parentCode = "") => {
    setEditingCode(null);
    setForm(emptyForm(valueType, parentCode));
    setFieldError(null);
    setDialogOpen(true);
  };

  const startEdit = (code: string) => {
    const n = flatFields.find((x) => x.code === code);
    if (!n) {
      setFieldError(`找不到科目「${code}」，请点刷新后重试`);
      return;
    }
    setEditingCode(n.code);
    setForm({
      name: n.name,
      code: n.code,
      valueType: n.valueType === "group" ? "group" : "boolean",
      parentCode: n.parentCode || "",
      sortOrder: String(n.sortOrder ?? 0),
    });
    setFieldError(null);
    setDialogOpen(true);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim()) return;
    if (form.valueType !== "group" && !form.parentCode.trim()) {
      setFieldError("科目必须选择所属分组");
      return;
    }
    setSaving(true);
    setFieldError(null);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      valueType: form.valueType,
      parentCode: form.valueType === "group" ? undefined : form.parentCode.trim(),
      sortOrder: Number(form.sortOrder) || 0,
    };
    const res = editingCode
      ? await updateEqaField(editingCode, payload)
      : await createEqaField(payload);
    setSaving(false);
    if (res.error) {
      setFieldError(res.error);
      return;
    }
    closeDialog(false);
    await load();
  };

  const onDelete = async (code: string) => {
    const n = flatFields.find((x) => x.code === code);
    if (!n) {
      setFieldError(`找不到科目「${code}」，请点刷新后重试`);
      return;
    }
    const kids = n.children?.length || 0;
    if (kids > 0) {
      setFieldError(`「${n.name}」下还有 ${kids} 个子科目，请先删除子科目`);
      return;
    }
    const usage = n.usageCount || 0;
    const tip =
      usage > 0
        ? `「${n.name}」已被 ${usage} 条参评记录引用，无法删除。请先在参评记录中取消勾选。`
        : `确定删除「${n.name}」？`;
    if (usage > 0) {
      setFieldError(tip);
      return;
    }
    const ok = await confirmDlg.ask({
      title: "删除 EQA 科目",
      description: tip,
      confirmLabel: "删除",
    });
    if (!ok) return;
    const res = await deleteEqaField(code);
    if (res.error) {
      setFieldError(res.error);
      return;
    }
    if (editingCode === code) closeDialog(false);
    await load();
  };

  const matchKw = (name: string, code: string) => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return true;
    return name.toLowerCase().includes(kw) || code.toLowerCase().includes(kw);
  };

  const visible = groups
    .filter((g) => group === "all" || group === g.code)
    .map((g) => ({
      ...g,
      children: (g.children || []).filter(
        (c) => matchKw(c.name, c.code) || matchKw(g.name, g.code),
      ),
    }))
    .filter((g) => g.children.length || matchKw(g.name, g.code));
  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <ListTree className="size-5" />
        </div>
        <div className="mr-auto">
          <h1 className="text-lg font-semibold">EQA 科目树</h1>
          <p className="text-sm text-muted-foreground">
            {groups.length} 个分组 · {subjectCount} 个科目
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="刷新科目"
            onClick={load}
            disabled={loading}
          >
            <RefreshCw className={loading ? "animate-spin" : ""} />
          </Button>
          <Button variant="outline" onClick={() => openCreate("group")}>
            新增分组
          </Button>
          <Button
            disabled={!groups.length}
            onClick={() => openCreate("boolean", group === "all" ? groups[0].code : group)}
          >
            <Plus />
            新增科目
          </Button>
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-44 flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label="搜索科目"
            className="pl-9"
            placeholder="搜索分组、科目或编码"
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setOpenGroups({});
            }}
          />
        </div>
        <Select
          value={group}
          onValueChange={(v) => {
            setGroup(v);
            setOpenGroups({});
          }}
        >
          <SelectTrigger aria-label="科目分组">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部分组</SelectItem>
            {groups.map((g) => (
              <SelectItem key={g.code} value={g.code}>
                {g.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(keyword || group !== "all") && (
          <Button
            variant="ghost"
            onClick={() => {
              setKeyword("");
              setGroup("all");
            }}
          >
            重置
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="space-y-4">
        {fieldError && !dialogOpen ? (
          <p className="text-sm text-destructive">{fieldError}</p>
        ) : null}
        {loading ? (
          <div className="flex justify-center py-8 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : groups.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            暂无科目，点击「新增分组」或「新增科目」开始
          </p>
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-dashed py-16 text-center text-sm text-muted-foreground">
            未找到匹配科目
          </p>
        ) : (
          visible.map((g) => {
            const open = openGroups[g.code] !== false;
            return (
              <div key={g.code} className="overflow-hidden rounded-xl border bg-card shadow-sm">
                <div className="flex flex-wrap items-center gap-1 bg-muted/50 px-3 py-2">
                  <button
                    type="button"
                    aria-expanded={open}
                    className="flex min-w-32 flex-1 items-center gap-2 text-left text-sm font-semibold"
                    onClick={() =>
                      setOpenGroups((s) => ({ ...s, [g.code]: !(s[g.code] !== false) }))
                    }
                  >
                    {open ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                    {g.name}
                    <span className="text-xs font-normal text-muted-foreground">
                      {(g.children || []).length} 科
                    </span>
                  </button>
                  <Button size="sm" variant="ghost" onClick={() => startEdit(g.code)}>
                    编辑
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openCreate("boolean", g.code)}>
                    加科目
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`删除${g.name}`}
                    disabled={!!groups.find((row) => row.code === g.code)?.children?.length}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => onDelete(g.code)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                {open ? (
                  <ul className="divide-y border-t">
                    {g.children.map((c) => (
                      <li
                        key={c.code}
                        className="grid grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4rem_auto] items-center gap-x-2 px-3 py-2 hover:bg-muted/30 text-sm"
                      >
                        <span className="break-all font-medium" title={c.name}>
                          {c.name}
                        </span>
                        <span
                          className="hidden lg:block truncate font-mono text-xs text-muted-foreground"
                          title={c.code}
                        >
                          {c.code}
                        </span>
                        <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                          {(c.usageCount || 0) > 0 ? `${c.usageCount} 次` : ""}
                        </span>
                        <div className="flex shrink-0 justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => startEdit(c.code)}>
                            编辑
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`删除${c.name}`}
                            disabled={!!c.usageCount}
                            title={c.usageCount ? "已被参评记录引用" : "删除"}
                            className="text-muted-foreground hover:text-destructive"
                            onClick={() => onDelete(c.code)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </li>
                    ))}
                    {g.children.length === 0 ? (
                      <li className="px-3 py-2 text-xs text-muted-foreground">
                        暂无科目，点击「加科目」添加
                      </li>
                    ) : null}
                  </ul>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <SubjectDialog
        {...{
          dialogOpen,
          closeDialog,
          saving,
          editingCode,
          form,
          setForm,
          fieldError,
          groups,
          onSubmit,
        }}
      />
      {confirmDlg.dialog}
    </>
  );
}

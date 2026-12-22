"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  Pencil,
  Search,
  FlaskConical,
  Loader2,
  Plus,
  RefreshCw,
} from "lucide-react";

import { useAuth } from "@/lib/auth";
import { isAdmin } from "@/lib/roles";
import {
  createAssayProject,
  fetchAssayTree,
  listAssayProjects,
  updateAssayProject,
  type AssayProject,
  type AssayTreeNode,
} from "@/features/assays/api";

import { Button } from "@/components/ui/button";
import { CatalogHistoryButton, CatalogImpactDialog, CatalogManageButton, CatalogVisibility } from "@/features/catalog/CatalogManagement";
import { AssayDialog, kindLabel, type FormState } from "./AssayDialog";
import { Input } from "@/components/ui/input";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const emptyForm = (kind: FormState["kind"] = "item", parentCode = ""): FormState => ({
  name: "",
  code: "",
  kind,
  parentCode,
  sortOrder: "0",
});

export default function AssayProjectsPage() {
  const [managedCode, setManagedCode] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const { user } = useAuth();
  const router = useRouter();
  const [tree, setTree] = useState<AssayTreeNode[]>([]);
  const [flatItems, setFlatItems] = useState<AssayProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm("line"));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openLines, setOpenLines] = useState<Record<string, boolean>>({});
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({});
  const [keyword, setKeyword] = useState("");

  useEffect(() => {
    if (user && !isAdmin(user)) router.replace("/dashboard");
  }, [user, router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [treeRes, listRes] = await Promise.all([
      fetchAssayTree(),
      listAssayProjects({ status: "all", kind: "all", page: 1, pageSize: 5000 }),
    ]);
    if (treeRes.error) setError(treeRes.error);
    if (listRes.error) setError(listRes.error);
    const items = treeRes.items || [];
    setTree(items.filter((line) => line.status !== "inactive").map((line) => ({
      ...line,
      children: (line.children ?? []).filter((cat) => cat.status !== "inactive").map((cat) => ({
        ...cat, children: (cat.children ?? []).filter((item) => item.status !== "inactive"),
      })),
    })));
    setFlatItems(listRes.items);
    const lines: Record<string, boolean> = {};
    const cats: Record<string, boolean> = {};
    for (const line of items) {
      lines[line.code] = true;
      for (const cat of line.children || []) cats[cat.code] = false;
    }
    setOpenLines((prev) => ({ ...lines, ...prev }));
    setOpenCats((prev) => ({ ...cats, ...prev }));
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user && isAdmin(user)) load();
  }, [user, load]);

  const closeDialog = (open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      setError(null);
      setEditingId(null);
      setForm(emptyForm("line"));
    }
  };

  const openCreate = (kind: FormState["kind"] = "line", parentCode = "") => {
    setEditingId(null);
    setForm(emptyForm(kind, parentCode));
    setError(null);
    setDialogOpen(true);
  };

  const startEdit = (code: string) => {
    const p = flatItems.find((x) => x.code === code);
    if (!p) {
      setError(`找不到项目「${code}」，请点刷新后重试`);
      return;
    }
    setEditingId(p.id);
    setForm({
      name: p.name,
      code: p.code || "",
      kind: (p.kind as FormState["kind"]) || "item",
      parentCode: p.parentCode || "",
      sortOrder: String(p.sortOrder ?? 0),
    });
    setError(null);
    setDialogOpen(true);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim()) return;
    if (form.kind !== "line" && !form.parentCode.trim()) {
      setError(`${kindLabel(form.kind)}必须选择上级项目`);
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      kind: form.kind,
      parentCode: form.kind === "line" ? undefined : form.parentCode.trim(),
      sortOrder: Number(form.sortOrder) || 0,
    };
    const res = editingId
      ? await updateAssayProject(editingId, payload)
      : await createAssayProject(payload);
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    closeDialog(false);
    await load();
  };

  const parentOptions = useMemo(() => {
    if (form.kind === "category") {
      return tree.map((l) => ({ code: l.code, name: l.name }));
    }
    if (form.kind === "item") {
      const out: { code: string; name: string }[] = [];
      for (const line of tree) {
        for (const cat of line.children || []) {
          out.push({ code: cat.code, name: `${line.name} / ${cat.name}` });
        }
      }
      return out;
    }
    return [];
  }, [form.kind, tree]);

  const [lineFilter, setLineFilter] = useState("all");
  const [searchOpen, setSearchOpen] = useState<Record<string, boolean>>({});
  const usage = useMemo(() => new Map(flatItems.map((p) => [p.code, p.usageCount])), [flatItems]);
  if (!user || !isAdmin(user)) return null;
  const term = keyword.trim().toLowerCase();
  const matches = (node: AssayTreeNode) =>
    [node.name, node.code].some((value) => value.toLowerCase().includes(term));
  const inactive = flatItems.filter((p) => p.status === "inactive");
  const inactiveVisible = inactive.filter((p) => !term || [p.name, p.code || ""].some((v) => v.toLowerCase().includes(term)));
  const selected = tree.some((l) => l.code === lineFilter) ? lineFilter : "all";
  const visible = tree
    .filter((l) => selected === "all" || l.code === selected)
    .flatMap((line) => {
      const categories = (line.children || []).flatMap((cat) => {
        const full = matches(line) || matches(cat);
        const children = full ? cat.children || [] : (cat.children || []).filter(matches);
        return full || children.length ? [{ ...cat, children }] : [];
      });
      return matches(line) || categories.length ? [{ ...line, children: categories }] : [];
    });
  const count = (line: (typeof visible)[number]) =>
    line.children.reduce((sum, c) => sum + c.children.length, 0);
  const expanded = (node: AssayTreeNode) =>
    term
      ? (searchOpen[node.code] ?? true)
      : node.kind === "line"
        ? openLines[node.code]
        : openCats[node.code];
  const toggle = (node: AssayTreeNode) => {
    const update = term ? setSearchOpen : node.kind === "line" ? setOpenLines : setOpenCats;
    update((prev) => ({ ...prev, [node.code]: !expanded(node) }));
  };
  const tools = (node: AssayTreeNode) => (
    <div className="flex shrink-0 items-center gap-0.5">
      {node.kind !== "item" && (
        <Button
          size="sm"
          variant="ghost"
          className="px-2 text-primary"
          onClick={() => openCreate(node.kind === "line" ? "category" : "item", node.code)}
        >
          <Plus />
          {node.kind === "line" ? "类别" : "细项"}
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground"
        aria-label={`编辑${node.name}`}
        title="编辑"
        onClick={() => startEdit(node.code)}
      >
        <Pencil />
      </Button>
      <CatalogManageButton name={node.name} onClick={() => setManagedCode(node.code)} />
    </div>
  );
  const heading = (node: AssayTreeNode, summary: string) => (
    <button
      type="button"
      className="flex min-w-0 flex-1 items-center gap-2 py-3 text-left hover:text-primary"
      aria-expanded={!!expanded(node)}
      onClick={() => toggle(node)}
    >
      <ChevronDown className={expanded(node) ? "size-4 shrink-0" : "size-4 shrink-0 -rotate-90"} />
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 break-all">
        <span className="font-medium">{node.name}</span>
        <span className="text-xs text-muted-foreground">{summary}</span>
      </span>
    </button>
  );
  return (
    <div className="flex flex-1 flex-col gap-5 overflow-auto p-4 md:p-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <FlaskConical className="size-5" />
        </div>
        <div className="flex-1">
          <h1 className="text-lg font-semibold">检测项目目录</h1>
          <p className="text-sm text-muted-foreground">
            {tree.length} 条检测线 · {tree.reduce((n, l) => n + (l.children?.length || 0), 0)}{" "}
            个类别 · {flatItems.filter((p) => p.kind === "item" && p.status !== "inactive").length} 个细项
          </p>
        </div>
        <Button
          variant="outline"
          aria-label="刷新目录"
          size="icon"
          disabled={loading}
          onClick={load}
        >
          <RefreshCw className={loading ? "animate-spin" : ""} />
        </Button>
        <CatalogHistoryButton domain="assay" />
        <Button onClick={() => openCreate()}>
          <Plus />
          新增
        </Button>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <CatalogVisibility showInactive={showInactive} onChange={setShowInactive} inactiveCount={inactive.length} />
        <div className="relative min-w-44 flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            type="search"
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setSearchOpen({});
            }}
            className="pl-9"
            placeholder="搜索检测线、类别、细项或编码"
            aria-label="搜索检测目录"
          />
        </div>
        {!showInactive && <Select value={selected} onValueChange={setLineFilter}>
          <SelectTrigger aria-label="筛选检测线">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部检测线</SelectItem>
            {tree.map((l) => (
              <SelectItem key={l.code} value={l.code}>
                {l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>}
        {(term || (!showInactive && selected !== "all")) && (
          <Button
            variant="ghost"
            onClick={() => {
              setKeyword("");
              setLineFilter("all");
              setSearchOpen({});
            }}
          >
            重置
          </Button>
        )}
      </div>
      {error && !dialogOpen && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {showInactive && !loading ? (
        <ul className="divide-y rounded-xl border bg-card">
          {inactiveVisible.map((p) => p.code && <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
            <span className="min-w-24 flex-1 break-all font-medium">{p.name}</span>
            <span className="text-xs text-muted-foreground">{kindLabel(p.kind || "item")}</span>
            <Button size="sm" variant="ghost" onClick={() => startEdit(p.code!)}>编辑</Button>
            <CatalogManageButton name={p.name} onClick={() => setManagedCode(p.code!)} />
          </li>)}
          {!inactiveVisible.length && <li className="p-5 text-center text-sm text-muted-foreground">没有符合条件的停用项目</li>}
        </ul>
      ) : loading ? (
        <Loader2 className="mx-auto my-12 animate-spin" />
      ) : !visible.length ? (
        <p className="rounded-xl border border-dashed py-16 text-center text-sm text-muted-foreground">
          {tree.length ? "没有匹配的检测项目" : "暂无检测项目"}
        </p>
      ) : (
        <div className="space-y-4 text-sm">
          {visible.map((line) => (
            <section
              key={line.code}
              className="overflow-hidden rounded-xl border bg-card shadow-sm"
            >
              <div className="flex items-center gap-2 bg-muted/50 px-3 sm:px-4">
                {heading(line, `${line.children.length} 个类别 · ${count(line)} 个细项`)}
                {tools(line)}
              </div>
              {expanded(line) && (
                <div>
                  {line.children.length === 0 && (
                    <p className="border-t p-4 text-muted-foreground">暂无类别</p>
                  )}
                  {line.children.map((cat) => (
                    <div key={cat.code} className="border-t">
                      <div className="flex items-center gap-2 pr-3 pl-5 sm:pr-4 sm:pl-10">
                        {heading(cat, `${cat.children.length} 项`)}
                        {tools(cat)}
                      </div>
                      {expanded(cat) && (
                        <ul className="ml-6 divide-y border-l-2 border-primary/20 bg-muted/20 sm:ml-12">
                          {!cat.children.length && (
                            <li className="p-3 text-muted-foreground">暂无细项</li>
                          )}
                          {cat.children.map((item) => (
                            <li
                              key={item.code}
                              className="flex items-center gap-3 px-3 py-2 hover:bg-muted/60 sm:px-4"
                            >
                              <div className="grid min-w-0 flex-1 items-center gap-x-2 break-all lg:grid-cols-2">
                                {item.name}
                                <span className="font-mono text-xs text-muted-foreground">
                                  {item.code}
                                </span>
                              </div>
                              <span className="text-xs text-muted-foreground">
                                {usage.get(item.code) ? usage.get(item.code) + " 家医院" : ""}
                              </span>
                              {tools(item)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
      <AssayDialog
        {...{
          dialogOpen,
          closeDialog,
          saving,
          editingId,
          form,
          setForm,
          error,
          parentOptions,
          onSubmit,
        }}
      />
      {managedCode && <CatalogImpactDialog key={managedCode} domain="assay" code={managedCode}
        onClose={() => setManagedCode(null)}
        onSaved={() => { setManagedCode(null); void load(); }} />}

    </div>
  );
}

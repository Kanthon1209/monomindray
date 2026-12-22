import { useEffect, useState } from "react";
import { fetchAssayTree, type AssayTreeNode } from "@/features/assays/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { leafItemsUnderLine } from "./deviceBlock";

export function DeviceAssays({
  line,
  codes,
  onChange,
}: {
  line: string;
  codes: string[];
  onChange: (line: string, codes: string[]) => void;
}) {
  const confirm = useConfirmDialog();
  const [tree, setTree] = useState<AssayTreeNode[]>([]);
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void fetchAssayTree()
      .then((res) => {
        if (!active) return;
        setFailed(Boolean(res.error));
        setTree(res.items.filter((n) => n.kind === "line"));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const items = leafItemsUnderLine(tree, line).filter((item) => item.status !== "inactive" || codes.includes(item.code));
  const matches = items.filter((item) =>
    item.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">检测项目 · 已选 {codes.length} 项</h3>
        <Select
          value={line || undefined}
          disabled={!tree.length}
          onValueChange={async (v) => {
            if (line === v) return;
            if (
              codes.length &&
              !(await confirm.ask({
                title: "切换检测线",
                description: "切换后会清空已选检测项目，确认继续？",
                confirmLabel: "切换",
              }))
            )
              return;
            setQuery("");
            onChange(v, []);
          }}
        >
          <SelectTrigger aria-label="所属检测线" className="w-44">
            <SelectValue placeholder="选择检测线" />
          </SelectTrigger>
          <SelectContent>
            {tree.filter((n) => n.status !== "inactive" || n.code === line).map((n) => (
              <SelectItem key={n.code} value={n.code}>
                {n.name}{n.status === "inactive" ? "（已停用）" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          检测项目加载失败，原有选择已保留
        </p>
      )}
      {line && items.length > 0 && (
        <>
          <Input
            type="search"
            aria-label="搜索检测项目"
            placeholder="搜索检测项目"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
            {matches.map((item) => {
              const checked = codes.includes(item.code);
              return (
                <button
                  key={item.code}
                  type="button"
                  aria-pressed={checked}
                  className="rounded-lg border px-2.5 py-1.5 text-xs hover:bg-muted aria-pressed:border-primary/30 aria-pressed:bg-primary/10 aria-pressed:text-primary"
                  onClick={() =>
                    onChange(
                      line,
                      checked ? codes.filter((c) => c !== item.code) : [...codes, item.code],
                    )
                  }
                >
                  {item.name}{item.status === "inactive" ? "（已停用）" : ""}
                </button>
              );
            })}
            {!matches.length && (
              <span className="text-xs text-muted-foreground">未找到检测项目</span>
            )}
          </div>
        </>
      )}
      {confirm.dialog}
    </section>
  );
}

import { ChartBar, Copy, FileDown, ImageDown, Layers, Map, PanelsTopLeft } from "lucide-react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuLabel,
} from "@/components/ui/context-menu";

type Action = () => void;

export function ChartContextMenu({
  map,
  hasCards,
  onSwitch,
  onExpand,
  onCollapse,
  onCopy,
  onReport,
  exporting,
  downloads,
}: {
  map: boolean;
  hasCards: boolean;
  onSwitch: Action;
  onExpand: Action;
  onCollapse: Action;
  onCopy: Action;
  onReport: Action;
  exporting: boolean;
  downloads: Record<"SVG" | "PNG" | "PDF" | "JPG", Action>;
}) {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const shortcut = mac ? "⇧⌘" : "Ctrl+Shift+";
  const shortcutClass = "text-[11px] tracking-normal";
  return (
    <ContextMenuContent className="w-56 rounded-xl p-1.5 shadow-xl [&_[role=menuitem]]:rounded-lg [&_[role=menuitem]]:py-2">
      <ContextMenuLabel className="text-xs text-muted-foreground">
        {map ? "城市地图" : "阶段对比"}
      </ContextMenuLabel>
      <ContextMenuItem onSelect={onSwitch}>
        {map ? <ChartBar /> : <Map />} {map ? "切换到阶段对比" : "切换到城市地图"}
      </ContextMenuItem>
      {map && (
        <ContextMenuItem onSelect={onExpand}>
          <PanelsTopLeft />
          展开全部城市卡片
        </ContextMenuItem>
      )}
      <ContextMenuItem disabled={!hasCards} onSelect={onCollapse}>
        <Layers />
        收起城市卡片
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={onCopy}>
        <Copy />
        复制图表
        <ContextMenuShortcut className={shortcutClass}>{mac ? "⌘C" : "Ctrl+C"}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuSub>
        <ContextMenuSubTrigger className="gap-2 rounded-lg py-2">
          <ImageDown className="size-4 text-muted-foreground" />
          下载图表
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="w-48 rounded-xl p-1.5">
          {(["SVG", "PNG", "PDF", "JPG"] as const).map((format, i) => (
            <ContextMenuItem key={format} className="rounded-lg py-2" onSelect={downloads[format]}>
              {format}
              <ContextMenuShortcut className={shortcutClass}>
                {shortcut}
                {"SPDJ"[i]}
              </ContextMenuShortcut>
            </ContextMenuItem>
          ))}
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuItem disabled={exporting} onSelect={onReport}>
        <FileDown className="text-primary" />
        {exporting ? "生成中…" : "导出分析报告"}
        <ContextMenuShortcut className={shortcutClass}>PDF</ContextMenuShortcut>
      </ContextMenuItem>
    </ContextMenuContent>
  );
}

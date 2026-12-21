import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/authorized-api";
import { mapAssignment, type SurveyAssignment } from "../assignments/api";
import { TaskFill } from "../assignments/SurveyTaskFillPage";
import { TaskCard } from "../assignments/SurveyTasksPage";
import { groupTasks } from "../assignments/taskGroups";

type Props = { collectorId: number; expire: (status?: number) => void };

export function CollectorTasks({ collectorId, expire }: Props) {
  const [id, setId] = useState("");
  const [revision, setRevision] = useState(0);
  const preview = useMemo(() => ({
    onBack: () => setId(""),
    load: async () => {
      const { data, error, status } = await apiFetch("GetSurveyPreviewForm", { path: { collectorId, id } });
      if (!data) {
        expire(status);
        return { error: error || "加载失败" };
      }
      return { assignment: mapAssignment(data.assignment) };
    },
  }), [collectorId, id, expire]);
  if (id) return <TaskFill key={id} id={id} preview={preview} />;
  return <TaskList key={revision} collectorId={collectorId} expire={expire}
    refresh={() => setRevision(revision + 1)} open={setId} />;
}

function TaskList({ collectorId, expire, refresh, open }: Props & { refresh: () => void; open: (id: string) => void }) {
  const [items, setItems] = useState<SurveyAssignment[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const result: SurveyAssignment[] = [];
      for (let page = 1; ; page++) {
        const { data, error, status } = await apiFetch("ListSurveyPreviewTasks", { path: { collectorId }, query: { page } });
        if (cancelled) return;
        if (!data) {
          expire(status);
          setError(error || "加载失败");
          return;
        }
        result.push(...data.items.map(mapAssignment));
        if (!data.items.length || result.length >= data.total) break;
      }
      setItems(result);
    }
    void load();
    return () => { cancelled = true; };
  }, [collectorId, expire]);
  const groups = groupTasks(items ?? []);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">{items ? "采集任务 · " + groups.length + " 项" : "采集任务"}</h3>
        <Button size="sm" variant="outline" onClick={refresh}><RefreshCw className="size-4" />刷新</Button>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> :
        !items || !groups.length ? <p className="text-sm text-muted-foreground">{items ? "暂无任务" : "正在加载…"}</p> :
        groups.map((group) => <TaskCard key={group.task.campaignId} group={group} actions={{ onPreview: (item) => open(item.id) }} />)}
    </div>
  );
}

import { Loader2, PanelsTopLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDisplayPreferences } from "@/lib/display-prefs";

const settings = [
  {
    key: "showUnsetStageCustomers",
    title: "看板显示",
    label: "显示未填写满意度的客户",
    description: "关闭后，客户阶段卡片只列出已填写满意度的客户。",
  },
  {
    key: "showSubmissionLog",
    title: "问卷发放",
    label: "显示提交与审核日志",
    description: "在问卷进度中查看热力图、提交和审核记录。",
  },
] as const;

export function AdminDisplaySettings() {
  const display = useDisplayPreferences();
  if (!display) return null;
  const { preferences, saving, error, refresh, update } = display;
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="border-b [.border-b]:pb-4">
        <CardTitle className="flex items-center gap-2 text-base">
          <PanelsTopLeft className="size-4 text-primary" />
          显示设置
        </CardTitle>
        <CardDescription>仅对你的账号生效，自动同步到其他设备。</CardDescription>
      </CardHeader>
      <CardContent>
        {!preferences && !error && <p role="status" className="text-sm text-muted-foreground">加载中…</p>}
        {preferences && (
          <div className="divide-y">
            {settings.map(({ key, title, label, description }) => (
              <section key={key} className="space-y-2 py-4 first:pt-0 last:pb-0">
                <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <label htmlFor={key} className="cursor-pointer text-sm font-medium">{label}</label>
                    <p id={key + "-description"} className="mt-1 text-sm text-muted-foreground">{description}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {saving === key && <Loader2 aria-label="保存中" className="size-4 animate-spin" />}
                    <button id={key} type="button" role="switch" aria-checked={preferences[key]}
                      aria-describedby={key + "-description"} disabled={!!saving}
                      onClick={() => update(key, !preferences[key])}
                      className="group h-6 w-11 cursor-pointer rounded-full bg-input p-0.5 transition-colors aria-checked:bg-primary disabled:cursor-wait disabled:opacity-60">
                      <span className="block size-5 rounded-full bg-background shadow-sm transition-transform group-aria-checked:translate-x-5" />
                    </button>
                  </div>
                </div>
              </section>
            ))}
          </div>
        )}
        {error && <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
          {error}
          <Button type="button" variant="link" size="sm" onClick={refresh}>重新加载</Button>
        </p>}
      </CardContent>
    </Card>
  );
}

import { continuousCollection } from "../distribution";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";

export function FillGuide() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <CircleHelp className="size-4" />填报指南
        </Button>
      </DialogTrigger>
      <DialogContent className="flex flex-col gap-0 overflow-hidden sm:max-w-md">
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-14">
          <DialogTitle>填报指南</DialogTitle>
          <DialogDescription>每家医院填一份问卷。</DialogDescription>
        </DialogHeader>
        <dl className="min-h-0 divide-y overflow-y-auto overscroll-contain px-5 text-sm leading-6 [&>div]:py-4 [&_dt]:mb-1 [&_dt]:font-semibold">
          <div>
            <dt>医院名称怎么填？</dt>
            <dd className="text-muted-foreground">
              专项采集会自动带入医院名称。自由采集时，先搜索已有客户，找不到再填写全称。
            </dd>
            <dd className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-muted px-3 py-2">
              <span className="text-muted-foreground">任务名称</span>
              <span>第一人民医院（血球）</span>
              <span className="text-muted-foreground">医院名称</span>
              <strong className="font-medium text-emerald-700 dark:text-emerald-400">第一人民医院</strong>
            </dd>
          </div>
          <div>
            <dt>填到一半怎么办？</dt>
            <dd className="text-muted-foreground">离开前保存草稿，下次点「继续填写」。</dd>
          </div>
          <div>
            <dt>提交后去哪看？</dt>
            <dd className="text-muted-foreground">
              回到「我的问卷」查看审核状态。驳回后可修改重提。「{continuousCollection.label}」提交后可继续采集下一家。
            </dd>
          </div>
        </dl>
      </DialogContent>
    </Dialog>
  );
}

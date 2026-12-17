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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>填报指南</DialogTitle>
          <DialogDescription>每家医院填一份问卷。</DialogDescription>
        </DialogHeader>
        <dl className="space-y-4 text-sm leading-relaxed">
          <div>
            <dt className="font-medium">医院名称怎么填？</dt>
            <dd className="text-muted-foreground">
              指定医院会自动带入名称。自选医院时，先搜索已有客户，找不到再填写全称。
            </dd>
            <dd className="mt-2 rounded-lg bg-muted px-3 py-2">
              任务为「第一人民医院（血球）」时，医院名称只填「第一人民医院」。
            </dd>
          </div>
          <div>
            <dt className="font-medium">填到一半怎么办？</dt>
            <dd className="text-muted-foreground">离开前保存草稿，下次点「继续填写」。</dd>
          </div>
          <div>
            <dt className="font-medium">提交后去哪看？</dt>
            <dd className="text-muted-foreground">
              回到「我的问卷」查看审核状态。驳回后可修改重提，自选医院还可以继续采集下一家。
            </dd>
          </div>
        </dl>
      </DialogContent>
    </Dialog>
  );
}

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { specialBlockInfo } from "@/features/surveys/templates/specialBlocks";
import { typeLabel } from "@/features/surveys/templates/fieldMapping";
import { Badge } from "@/components/ui/badge";
import { DeviceBlockField } from "@/features/devices/DeviceBlockField";
import { normalizeDeviceSubFieldRequired, type DeviceSubFieldKey } from "@/features/devices/deviceBlock";
import { Button } from "@/components/ui/button";
import { ChevronUp, ChevronDown, Loader2 } from "lucide-react";
import { EqaParticipationField } from "@/features/eqa/ParticipationField";
import { AssayTreeField } from "@/features/assays/AssayTreeField";
import type { TemplateManager } from "./useTemplateManager";

export function BlockDialog({ manager }: { manager: TemplateManager }) {
  const {
    specialBlockOpen,
    setSpecialBlockOpen,
    setSpecialBlockField,
    setSpecialBlockTemplateId,
    specialBlockField,
    error,
    eqaSubjectCatalog,
    saving,
    toggleDeviceSubFieldRequired,
    reorderDeviceSubField,
    onDeleteSpecialBlock,
  } = manager;
  return (
    <>
      <Dialog
        open={specialBlockOpen}
        onOpenChange={(open) => {
          setSpecialBlockOpen(open);
          if (!open) {
            setSpecialBlockField(null);
            setSpecialBlockTemplateId(null);
          }
        }}
      >
        <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
            <DialogTitle>
              {specialBlockField
                ? specialBlockInfo(specialBlockField)?.title ||
                  specialBlockField.label ||
                  specialBlockField.key
                : "特殊块"}
            </DialogTitle>
            <DialogDescription>
              {specialBlockField
                ? specialBlockInfo(specialBlockField)?.summary || "查看该特殊块采集的每一个字段"
                : "查看采集字段明细"}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4 text-sm">
            {error ? (
              <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            ) : null}
            {specialBlockField ? (
              <>
                <div className="rounded-lg border bg-muted/40 px-3 py-2">
                  <div className="text-xs text-muted-foreground">模板字段</div>
                  <div className="font-medium">
                    {specialBlockField.label || specialBlockField.key}
                  </div>
                  <div className="mt-1 font-mono text-xs text-muted-foreground">
                    key: {specialBlockField.key}
                    {specialBlockField.target ? ` · target: ${specialBlockField.target}` : ""}
                    {" · "}
                    {typeLabel(specialBlockField.type || "")}
                  </div>
                </div>
                {specialBlockInfo(specialBlockField)?.legacy ? (
                  <p className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground">
                    此为历史「检测项目」块。新采集请用设备列表覆盖细项；可在此删除本块以免与设备信息冲突。
                  </p>
                ) : null}

                <div className="space-y-3">
                  <div>
                    <p className="text-sm font-semibold">本块采集的全部字段</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      采集员在填报端会填写下列每一项（模板结构预览，无答卷值）。
                      {(specialBlockField.type || "").toLowerCase() === "device_block"
                        ? " 可用上下箭头调整子字段顺序；点「必填/选填」切换是否必填。"
                        : ""}
                    </p>
                  </div>

                  {(specialBlockField.type || "").toLowerCase() === "eqa_block" ? (
                    <div className="space-y-4">
                      <div className="rounded-xl border bg-card p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-medium">参评年份</div>
                            <div className="font-mono text-[11px] text-muted-foreground">year</div>
                          </div>
                          <Badge variant="outline">数字</Badge>
                        </div>
                        <p className="mt-1.5 text-xs text-muted-foreground">默认当年，可改</p>
                      </div>

                      {specialBlockField.enableNational !== false ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium">国家级（国考）科目</p>
                            <Badge variant="secondary">
                              {eqaSubjectCatalog.loading
                                ? "加载中…"
                                : `${eqaSubjectCatalog.national.length} 项`}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              勾选任一科目即算参与国考
                            </span>
                          </div>
                          {eqaSubjectCatalog.error ? (
                            <p className="text-xs text-destructive">{eqaSubjectCatalog.error}</p>
                          ) : null}
                          <div className="grid gap-2 sm:grid-cols-2">
                            {eqaSubjectCatalog.national.map((s) => (
                              <div
                                key={s.code}
                                className="rounded-xl border bg-card shadow-xs px-3 py-2"
                              >
                                <div className="font-medium">{s.name}</div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    {s.code}
                                  </span>
                                  <Badge variant="outline" className="text-[10px]">
                                    是/否
                                  </Badge>
                                </div>
                              </div>
                            ))}
                            {!eqaSubjectCatalog.loading &&
                            !eqaSubjectCatalog.error &&
                            eqaSubjectCatalog.national.length === 0 ? (
                              <p className="text-xs text-muted-foreground sm:col-span-2">
                                暂无国考科目字典
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ) : null}

                      {specialBlockField.enableProvincial !== false ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium">省级（省考）科目</p>
                            <Badge variant="secondary">
                              {eqaSubjectCatalog.loading
                                ? "加载中…"
                                : `${eqaSubjectCatalog.provincial.length} 项`}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              勾选任一科目即算参与省考
                            </span>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {eqaSubjectCatalog.provincial.map((s) => (
                              <div
                                key={s.code}
                                className="rounded-xl border bg-card shadow-xs px-3 py-2"
                              >
                                <div className="font-medium">{s.name}</div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    {s.code}
                                  </span>
                                  <Badge variant="outline" className="text-[10px]">
                                    是/否
                                  </Badge>
                                </div>
                              </div>
                            ))}
                            {!eqaSubjectCatalog.loading &&
                            !eqaSubjectCatalog.error &&
                            eqaSubjectCatalog.provincial.length === 0 ? (
                              <p className="text-xs text-muted-foreground sm:col-span-2">
                                暂无省考科目字典
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(specialBlockInfo(specialBlockField)?.collectFields || []).map(
                        (cf, i, arr) => {
                          const canReorder =
                            (specialBlockField.type || "").toLowerCase() === "device_block";
                          return (
                            <div
                              key={cf.key}
                              className="rounded-xl border bg-card shadow-xs px-3 py-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-medium">
                                    {cf.label}
                                    {canReorder &&
                                    normalizeDeviceSubFieldRequired(
                                      specialBlockField.subFieldRequired,
                                    ).includes(
                                      cf.key.replace(/^devices\[\]\./, "") as DeviceSubFieldKey,
                                    ) ? (
                                      <span className="ml-0.5 text-destructive">*</span>
                                    ) : null}
                                  </div>
                                  <div className="font-mono text-[11px] text-muted-foreground">
                                    {cf.key}
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  <Badge variant="outline">{typeLabel(cf.type)}</Badge>
                                  {canReorder ? (
                                    <>
                                      {(() => {
                                        const short = cf.key.replace(/^devices\[\]\./, "");
                                        const reqSet = new Set(
                                          normalizeDeviceSubFieldRequired(
                                            specialBlockField.subFieldRequired,
                                          ),
                                        );
                                        const isReq = reqSet.has(short as DeviceSubFieldKey);
                                        return (
                                          <Button
                                            type="button"
                                            variant={isReq ? "default" : "outline"}
                                            size="sm"
                                            className="h-7 px-2 text-xs"
                                            disabled={saving}
                                            title={
                                              isReq
                                                ? "当前必填，点击改为选填"
                                                : "当前选填，点击改为必填"
                                            }
                                            onClick={() =>
                                              void toggleDeviceSubFieldRequired(cf.key)
                                            }
                                          >
                                            {isReq ? "必填" : "选填"}
                                          </Button>
                                        );
                                      })()}
                                      <div className="flex flex-col">
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon"
                                          className="h-6 w-6"
                                          disabled={saving || i === 0}
                                          title="上移"
                                          onClick={() => void reorderDeviceSubField(cf.key, -1)}
                                        >
                                          <ChevronUp className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon"
                                          className="h-6 w-6"
                                          disabled={saving || i === arr.length - 1}
                                          title="下移"
                                          onClick={() => void reorderDeviceSubField(cf.key, 1)}
                                        >
                                          <ChevronDown className="h-3.5 w-3.5" />
                                        </Button>
                                      </div>
                                    </>
                                  ) : null}
                                </div>
                              </div>
                              {cf.hint ? (
                                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                                  {cf.hint}
                                </p>
                              ) : null}
                            </div>
                          );
                        },
                      )}
                    </div>
                  )}
                </div>

                <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                  {(specialBlockInfo(specialBlockField)?.bullets || []).map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>

                <div className="space-y-2">
                  <p className="text-sm font-semibold">采集表单预览</p>
                  <p className="text-xs text-muted-foreground">
                    与填报端一致的只读预览（空值示意）。
                  </p>
                  <div className="rounded-xl border bg-card shadow-xs p-3">
                    {(specialBlockField.type || "").toLowerCase() === "eqa_block" ? (
                      <EqaParticipationField
                        value={undefined}
                        onChange={() => {}}
                        disabled
                        config={{
                          enableNational: specialBlockField.enableNational !== false,
                          enableProvincial: specialBlockField.enableProvincial !== false,
                        }}
                      />
                    ) : (specialBlockField.type || "").toLowerCase() === "device_block" ? (
                      <DeviceBlockField
                        value={{
                          devices: [
                            {
                              brand: "迈瑞",
                              model: "",
                              serialNo: "",
                              installedAt: "",
                              enabledAt: "",
                              usageLocation: "",
                              assayLineCode: "",
                              itemCodes: [],
                              serviceEvaluation: "",
                              reagentBrand: "",
                              monthlySampleVolume: "",
                              deptHead: "",
                              channelCsa: "",
                            },
                          ],
                        }}
                        onChange={() => {}}
                        disabled
                        subFieldOrder={specialBlockField.subFieldOrder}
                        subFieldRequired={specialBlockField.subFieldRequired}
                      />
                    ) : (specialBlockField.type || "").toLowerCase() === "assay_block" ? (
                      <AssayTreeField value={undefined} onChange={() => {}} disabled />
                    ) : null}
                  </div>
                </div>
              </>
            ) : null}
          </div>
          <DialogFooter className="shrink-0 border-t px-5 py-3">
            <Button
              type="button"
              variant="destructive"
              disabled={saving || !specialBlockField}
              onClick={() => void onDeleteSpecialBlock()}
            >
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              删除此块
            </Button>
            <div className="flex flex-1 justify-end">
              <Button type="button" variant="outline" onClick={() => setSpecialBlockOpen(false)}>
                关闭
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

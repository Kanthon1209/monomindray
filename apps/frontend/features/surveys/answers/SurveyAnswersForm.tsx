import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import { EqaParticipationField } from "@/features/eqa/ParticipationField";
import { AssayTreeField } from "@/features/assays/AssayTreeField";
import { DeviceBlockField } from "@/features/devices/DeviceBlockField";
import { Button } from "@/components/ui/button";
import { useSurveyAnswers } from "./useSurveyAnswers";
import { createScalarRenderer } from "./scalarRenderer";
import type { SurveyAnswersFormProps } from "./useSurveyAnswers";

export function SurveyAnswersForm(props: SurveyAnswersFormProps & { sectionIdPrefix?: string }) {
  const state = useSurveyAnswers(props);
  const {
    className,
    sections,
    collapsedSections,
    setCollapsedSections,
    answers,
    isFieldDisabled,
    setField,
    allowLockedEdit,
    lockedSet,
    devicesField,
    disabled,
    addDevice,
    devices,
    removeDevice,
    setDeviceField,
    confirmDlg,
  } = state;
  const renderScalar = createScalarRenderer(state);
  return (
    <div className={className ? `space-y-5 ${className}` : "space-y-5"}>
      {sections.map(([section, fields], index) => {
        const eqaFields = fields.filter((f) => f.type === "eqa_block");
        const assayFields = fields.filter((f) => f.type === "assay_block");
        const deviceFields = fields.filter((f) => f.type === "device_block");
        const scalarFields = fields.filter(
          (f) => f.type !== "eqa_block" && f.type !== "assay_block" && f.type !== "device_block",
        );
        const mostlyBoolean =
          scalarFields.length > 0 &&
          scalarFields.filter((f) => f.type === "boolean").length >=
            Math.ceil(scalarFields.length * 0.6);
        const sectionOpen = !collapsedSections[section];
        return (
          <div
            key={section}
            id={props.sectionIdPrefix ? `${props.sectionIdPrefix}-${index}` : undefined}
            className="rounded-xl border bg-card shadow-sm"
          >
            <button
              type="button"
              onClick={() =>
                setCollapsedSections((s) => ({
                  ...s,
                  [section]: !s[section],
                }))
              }
              className="flex w-full items-center gap-2 rounded-xl bg-muted/25 px-4 py-3 text-left transition-colors hover:bg-muted/50 sm:px-5"
              aria-expanded={sectionOpen}
            >
              {sectionOpen ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              <h3 className="min-w-0 flex-1 text-sm font-semibold">{section}</h3>
              <span className="shrink-0 text-[11px] text-muted-foreground">{fields.length} 项</span>
            </button>
            {sectionOpen ? (
              <div className="space-y-4 border-t px-4 py-4 sm:px-5 sm:py-5">
                {eqaFields.map((field) => (
                  <div key={field.key} className="space-y-2">
                    <Label>
                      {field.label}
                      {field.required ? <span className="text-destructive"> *</span> : null}
                    </Label>
                    <EqaParticipationField
                      value={answers[field.key]}
                      disabled={isFieldDisabled(field.key)}
                      config={{
                        enableNational: field.enableNational !== false,
                        enableProvincial: field.enableProvincial !== false,
                      }}
                      onChange={(v) => setField(field.key, v)}
                    />
                  </div>
                ))}
                {assayFields.map((field) => (
                  <div key={field.key} className="space-y-2">
                    <Label>
                      {field.label}
                      {field.required ? <span className="text-destructive"> *</span> : null}
                    </Label>
                    <AssayTreeField
                      value={answers[field.key]}
                      disabled={isFieldDisabled(field.key)}
                      onChange={(v) => setField(field.key, v)}
                    />
                  </div>
                ))}
                {deviceFields.map((field) => (
                  <div key={field.key} className="space-y-2">
                    <Label>
                      {field.label}
                      {field.required ? <span className="text-destructive"> *</span> : null}
                    </Label>
                    <DeviceBlockField
                      value={answers[field.key]}
                      disabled={isFieldDisabled(field.key)}
                      onChange={(v) => setField(field.key, v)}
                      subFieldOrder={field.subFieldOrder}
                      subFieldRequired={field.subFieldRequired}
                    />
                  </div>
                ))}
                {scalarFields.length === 0 ? null : mostlyBoolean ? (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {scalarFields.map((field) => (
                      <label
                        key={field.key}
                        className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border bg-card px-2.5 transition-colors hover:border-primary/30 has-[:checked]:border-primary/35 has-[:checked]:bg-primary/5 has-[:checked]:text-primary py-2 text-sm"
                      >
                        {field.type === "boolean" ? (
                          <>
                            <input
                              type="checkbox"
                              className="size-4 rounded border accent-primary"
                              checked={!!answers[field.key]}
                              disabled={isFieldDisabled(field.key)}
                              onChange={(e) => setField(field.key, e.target.checked)}
                            />
                            <span>
                              {field.label}
                              {field.required ? <span className="text-destructive"> *</span> : null}
                            </span>
                          </>
                        ) : (
                          <div className="w-full space-y-2">
                            <Label>
                              {field.label}
                              {field.required ? <span className="text-destructive"> *</span> : null}
                            </Label>
                            {renderScalar(
                              field,
                              answers[field.key],
                              (v) => setField(field.key, v),
                              isFieldDisabled(field.key),
                            )}
                          </div>
                        )}
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {scalarFields.map((field) => (
                      <div
                        key={field.key}
                        className={
                          (field.type === "string_array" ||
                            field.type === "multi_enum" ||
                            field.type === "multi_select") &&
                          Array.isArray(field.options) &&
                          field.options.length > 0
                            ? "space-y-2 md:col-span-2"
                            : "space-y-2"
                        }
                      >
                        <Label>
                          {field.label}
                          {field.required ? <span className="text-destructive"> *</span> : null}
                          {!allowLockedEdit && lockedSet.has(field.key) ? (
                            <span className="ml-2 text-xs font-normal text-muted-foreground">
                              （已锁定）
                            </span>
                          ) : null}
                        </Label>
                        {renderScalar(
                          field,
                          answers[field.key],
                          (v) => setField(field.key, v),
                          isFieldDisabled(field.key),
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        );
      })}

      {devicesField ? (
        <div
          id={props.sectionIdPrefix ? `${props.sectionIdPrefix}-${sections.length}` : undefined}
          className="rounded-xl border bg-card shadow-sm"
        >
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() =>
                setCollapsedSections((s) => ({
                  ...s,
                  __devices__: !s.__devices__,
                }))
              }
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
              aria-expanded={!collapsedSections.__devices__}
            >
              {!collapsedSections.__devices__ ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              <h3 className="min-w-0 flex-1 text-sm font-semibold">
                {devicesField.label || "设备列表"}
                {devicesField.required ? <span className="text-destructive"> *</span> : null}
              </h3>
            </button>
            {!disabled ? (
              <Button type="button" size="sm" variant="outline" onClick={addDevice}>
                <Plus className="mr-1 h-4 w-4" />
                添加{devicesField.itemLabel || "设备"}
              </Button>
            ) : null}
          </div>
          {!collapsedSections.__devices__ ? (
            <div className="space-y-4 border-t px-4 py-4 sm:px-5 sm:py-5">
              {devices.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  尚未添加设备。请点击「添加」录入迈瑞装机。
                </p>
              ) : null}
              {devices.map((row, index) => (
                <div key={index} className="space-y-3 rounded-xl border border-dashed p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">
                      {devicesField.itemLabel || "设备"} #{index + 1}
                    </p>
                    {!disabled ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => removeDevice(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    {(devicesField.fields || []).map((field) => (
                      <div key={field.key} className="space-y-2">
                        <Label>
                          {field.label}
                          {field.required ? <span className="text-destructive"> *</span> : null}
                        </Label>
                        {renderScalar(
                          field,
                          row[field.key],
                          (v) => setDeviceField(index, field.key, v),
                          disabled,
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {confirmDlg.dialog}
    </div>
  );
}

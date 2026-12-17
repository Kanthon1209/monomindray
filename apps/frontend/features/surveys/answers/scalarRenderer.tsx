import { type SurveyField } from "@/features/surveys/schema";
import {
  asStringArray,
  isMspOrderNoField,
  isHospitalNameField,
  hospitalLevelPresets,
  isHospitalTypeField,
  TYPE_OPTIONS,
  isProvinceField,
  isCityField,
  isDistrictField,
} from "@/features/surveys/answers/fields";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { HospitalNameTypeahead } from "@/features/hospitals/HospitalNameTypeahead";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { CHINA_PROVINCES, citiesForProvince, districtsForCity } from "@/lib/china-regions";
import { regionLabelFromProvince } from "@/lib/hospital-archive";
import { DateMaskInput } from "@/components/ui/date-mask-input";
import type { SurveyAnswersState } from "./useSurveyAnswers";

export function createScalarRenderer({
  campaignTitle,
  hospitalBound,
  allowLockedEdit,
  hospitalName,
  onLinkedHospitalIdChange,
  setPrefillHint,
  applyHospitalPick,
  lookupHospitalByTypedName,
  prefillHint,
  setAnswers,
  cityFieldKey,
  districtFieldKey,
  regionFieldKey,
  provinceValue,
  cityOptions,
  provinceFieldKey,
  pca,
  cityValue,
  districtOptions,
}: SurveyAnswersState) {
  const renderScalar = (
    field: SurveyField,
    value: any,
    onChange: (v: any) => void,
    disabled: boolean,
  ) => {
    // 多选复选框：string_array / multi_enum + options
    if (
      (field.type === "string_array" ||
        field.type === "multi_enum" ||
        field.type === "multi_select") &&
      Array.isArray(field.options) &&
      field.options.length > 0
    ) {
      const selected = new Set(asStringArray(value));
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {field.options.map((opt) => {
            const checked = selected.has(opt);
            return (
              <label
                key={opt}
                className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border bg-card px-2.5 transition-colors hover:border-primary/30 has-[:checked]:border-primary/35 has-[:checked]:bg-primary/5 has-[:checked]:text-primary py-1.5 text-sm"
              >
                <input
                  type="checkbox"
                  className="size-4 rounded border accent-primary"
                  checked={checked}
                  disabled={disabled}
                  onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(opt);
                    else next.delete(opt);
                    onChange(Array.from(next));
                  }}
                />
                <span>{opt}</span>
              </label>
            );
          })}
        </div>
      );
    }

    if (
      field.key === "mindrayProjects" ||
      field.key === "newProjects" ||
      (field.target || "").includes("mindrayProjects") ||
      (field.target || "").includes("newProjects")
    ) {
      return (
        <p className="text-sm text-muted-foreground">
          旧版「开展项目」字段已停用，请使用模板中的「检测项目」块采集。
        </p>
      );
    }

    if (field.type === "string_array") {
      const arr = asStringArray(value);
      return (
        <Input
          value={arr.join("、")}
          disabled={disabled}
          placeholder="多项用顿号分隔"
          onChange={(e) =>
            onChange(
              e.target.value
                .split(/[/、,，;；|]+/)
                .map((s) => s.trim())
                .filter(Boolean),
            )
          }
        />
      );
    }
    if (field.type === "boolean") {
      return (
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 rounded border accent-primary"
            checked={!!value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
          />
          <span>{value ? "是" : "否"}</span>
        </label>
      );
    }
    if (field.type === "enum" && Array.isArray(field.options) && field.options.length) {
      return (
        <Select value={String(value || "")} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger>
            <SelectValue placeholder="请选择" />
          </SelectTrigger>
          <SelectContent>
            {field.options.map((o) => (
              <SelectItem key={o} value={o}>
                {o === "national" ? "国家" : o === "provincial" ? "省级" : o}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    // MSP工单号等可能被错标成 number；工单号需允许字母/短横线，强制文本输入
    if (field.type === "number" && !isMspOrderNoField(field)) {
      return (
        <Input
          type="number"
          value={value == null ? "" : String(value)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        />
      );
    }
    if (isMspOrderNoField(field)) {
      return (
        <Input
          type="text"
          inputMode="text"
          autoComplete="off"
          placeholder="输入 MSP 工单号"
          value={value == null ? "" : String(value)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    }
    if (isHospitalNameField(field)) {
      const nameLocked = disabled || (hospitalBound && !allowLockedEdit);
      if (nameLocked) {
        return (
          <Input
            value={
              (value == null || value === "") && hospitalName
                ? hospitalName
                : value == null
                  ? ""
                  : String(value)
            }
            disabled
            readOnly
          />
        );
      }
      return (
        <>
          <HospitalNameTypeahead
            value={value == null ? "" : String(value)}
            disabled={disabled}
            placeholder="搜索或填写医院全称"
            onChange={(v) => {
              // Bound identity stays; admin is renaming in place, not re-binding.
              if (!hospitalBound) {
                onLinkedHospitalIdChange?.(undefined);
              }
              setPrefillHint(null);
              onChange(v);
            }}
            onSelectHospital={hospitalBound ? undefined : applyHospitalPick}
            onBlur={hospitalBound ? undefined : lookupHospitalByTypedName}
          />
          {!hospitalBound && campaignTitle && String(value).trim() === campaignTitle.trim() && (
            <p className="mt-1 text-xs text-amber-700 dark:text-amber-300" role="status">
              与任务名称相同，请核对医院全称，去掉采集项目。
            </p>
          )}
          {prefillHint && !hospitalBound ? (
            <p className="mt-1 text-xs text-muted-foreground">{prefillHint}</p>
          ) : null}
        </>
      );
    }
    const levelPresets = hospitalLevelPresets(field);
    if (levelPresets) {
      return (
        <Select value={String(value || "")} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger>
            <SelectValue placeholder="请选择" />
          </SelectTrigger>
          <SelectContent>
            {levelPresets.map((o) => (
              <SelectItem key={o} value={o}>
                {o}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    if (isHospitalTypeField(field)) {
      return (
        <Select value={String(value || "")} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger>
            <SelectValue placeholder="选择类型" />
          </SelectTrigger>
          <SelectContent>
            {TYPE_OPTIONS.map((o) => (
              <SelectItem key={o} value={o}>
                {o}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }

    if (isProvinceField(field)) {
      return (
        <ComboboxInput
          value={value == null ? "" : String(value)}
          disabled={disabled}
          placeholder="请从列表选择省份"
          options={CHINA_PROVINCES}
          onChange={(province) => {
            const exactKnown = CHINA_PROVINCES.includes(province);
            const cities = citiesForProvince(province);
            const autoRegion = exactKnown ? regionLabelFromProvince(province) : "";
            setAnswers((prev) => {
              const next = { ...prev, [field.key]: province };
              if (exactKnown && cityFieldKey) {
                const curCity = String(prev[cityFieldKey] || "");
                if (curCity && cities.length > 0 && !cities.includes(curCity)) {
                  next[cityFieldKey] = "";
                  if (districtFieldKey) next[districtFieldKey] = "";
                }
              }
              // 区域由省份派生（华东/华北…）；选中已知省时始终覆盖
              if (regionFieldKey && exactKnown) {
                next[regionFieldKey] = autoRegion;
              }
              return next;
            });
          }}
        />
      );
    }
    if (isCityField(field)) {
      return (
        <ComboboxInput
          value={value == null ? "" : String(value)}
          disabled={disabled}
          placeholder={provinceValue ? "请从列表选择城市" : "请先选择省份"}
          options={cityOptions}
          onChange={(city) => {
            const exactKnown = cityOptions.includes(city);
            setAnswers((prev) => {
              const next = { ...prev, [field.key]: city };
              if (exactKnown && districtFieldKey) {
                const cur = String(prev[districtFieldKey] || "");
                const districts = districtsForCity(
                  String(prev[provinceFieldKey || ""] || provinceValue),
                  city,
                  pca,
                );
                if (cur && districts.length > 0 && !districts.includes(cur)) {
                  next[districtFieldKey] = "";
                }
              }
              return next;
            });
          }}
        />
      );
    }
    if (isDistrictField(field)) {
      return (
        <ComboboxInput
          value={value == null ? "" : String(value)}
          disabled={disabled}
          placeholder={
            cityValue
              ? districtOptions.length
                ? "请从列表选择区县"
                : "请先选择有区县目录的城市"
              : "请先选择城市"
          }
          options={districtOptions}
          onChange={onChange}
        />
      );
    }

    if ((field.type || "").toLowerCase() === "date") {
      return (
        <DateMaskInput
          label={field.label || "日期"}
          value={value == null ? "" : String(value)}
          disabled={disabled}
          onChange={onChange}
        />
      );
    }

    return (
      <Input
        value={value == null ? "" : String(value)}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  };
  return renderScalar;
}

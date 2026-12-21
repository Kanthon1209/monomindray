import { type SurveyField } from "@/features/surveys/schema";
import {
  type Dispatch,
  type SetStateAction,
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
} from "react";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  type ChinaPcaData,
  loadChinaPca,
  citiesForProvince,
  districtsForCity,
} from "@/lib/china-regions";
import {
  groupBySection,
  isProvinceField,
  isCityField,
  isDistrictField,
  isRegionField,
  isHospitalNameField,
} from "@/features/surveys/answers/fields";
import { emptyDevice } from "@/features/surveys/answers/validation";
import {
  type HospitalSearchOption,
  fetchSurveyHospitalPrefill,
} from "@/features/surveys/hospital-prefill";
import { regionLabelFromProvince } from "@/lib/hospital-archive";
import { mergeHospitalPrefillAnswers, type PrefillMergeMode } from "@/features/surveys/answers/mergePrefill";

export type SurveyAnswersFormProps = {
  fields: SurveyField[];
  sections?: string[] | null;
  answers: Record<string, any>;
  onAnswersChange: Dispatch<SetStateAction<Record<string, any>>>;
  disabled?: boolean;
  lockedKeys?: Iterable<string>;
  /** When true, campaign-locked fields stay editable (admin correcting answers). */
  allowLockedEdit?: boolean;
  hospitalBound?: boolean;
  hospitalName?: string;
  assignmentId?: string;
  campaignTitle?: string;
  linkedHospitalId?: number;
  onLinkedHospitalIdChange?: (id: number | undefined) => void;
  className?: string;
};

export function useSurveyAnswers({
  fields,
  sections: sectionOrder,
  answers,
  onAnswersChange,
  disabled = false,
  lockedKeys,
  allowLockedEdit = false,
  hospitalBound = false,
  hospitalName,
  assignmentId,
  campaignTitle,
  linkedHospitalId,
  onLinkedHospitalIdChange,
  className,
}: SurveyAnswersFormProps) {
  const confirmDlg = useConfirmDialog();
  const [pca, setPca] = useState<ChinaPcaData | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [prefillHint, setPrefillHint] = useState<string | null>(null);
  const lastPrefillRef = useRef<Record<string, any> | null>(null);
  const prefillSeqRef = useRef(0);
  const boundPrefillDoneRef = useRef<string>("");

  useEffect(() => {
    let cancelled = false;
    loadChinaPca()
      .then((data) => {
        if (!cancelled) setPca(data);
      })
      .catch(() => {
        if (!cancelled) setPca(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const flatFields = useMemo(() => fields.filter((f) => f.type !== "repeat"), [fields]);
  const repeatFields = useMemo(() => fields.filter((f) => f.type === "repeat"), [fields]);
  const sections = useMemo(
    () => groupBySection(flatFields, sectionOrder),
    [flatFields, sectionOrder],
  );
  const devicesField = repeatFields.find((f) => f.key === "devices") || null;

  const provinceFieldKey = useMemo(() => flatFields.find(isProvinceField)?.key, [flatFields]);
  const cityFieldKey = useMemo(() => flatFields.find(isCityField)?.key, [flatFields]);
  const districtFieldKey = useMemo(() => flatFields.find(isDistrictField)?.key, [flatFields]);
  const regionFieldKey = useMemo(() => flatFields.find(isRegionField)?.key, [flatFields]);
  const provinceValue = provinceFieldKey ? String(answers[provinceFieldKey] || "") : "";
  const cityValue = cityFieldKey ? String(answers[cityFieldKey] || "") : "";
  const cityOptions = useMemo(() => {
    const fromProvince = citiesForProvince(provinceValue);
    return fromProvince.length > 0 ? fromProvince : [];
  }, [provinceValue]);
  const districtOptions = useMemo(
    () => districtsForCity(provinceValue, cityValue, pca),
    [provinceValue, cityValue, pca],
  );

  const lockedSet = useMemo(() => {
    const s = new Set(lockedKeys || []);
    // Collectors: a bound assignment keeps 客户/医院名称 locked.
    // Admins correcting a pending submission may edit the name in place.
    if (hospitalBound && !allowLockedEdit) {
      for (const f of fields) {
        if (f.type === "repeat") continue;
        if (isHospitalNameField(f)) s.add(f.key);
      }
    }
    return s;
  }, [lockedKeys, hospitalBound, allowLockedEdit, fields]);

  const isFieldDisabled = (key: string) => disabled || (!allowLockedEdit && lockedSet.has(key));

  const setField = (key: string, value: any) => {
    if (isFieldDisabled(key)) return;
    onAnswersChange((prev) => ({ ...prev, [key]: value }));
  };

  const devices: Record<string, any>[] =
    devicesField && Array.isArray(answers.devices)
      ? answers.devices.filter(
          (row): row is Record<string, any> =>
            row != null && typeof row === "object" && !Array.isArray(row),
        )
      : [];

  const setDeviceField = (index: number, key: string, value: any) => {
    onAnswersChange((prev) => {
      const list = Array.isArray(prev.devices) ? [...prev.devices] : [];
      const row = { ...(list[index] || {}) };
      row[key] = value;
      list[index] = row;
      return { ...prev, devices: list };
    });
  };

  const addDevice = () => {
    if (!devicesField?.fields) return;
    onAnswersChange((prev) => {
      const list = Array.isArray(prev.devices) ? [...prev.devices] : [];
      list.push(emptyDevice(devicesField.fields || []));
      return { ...prev, devices: list };
    });
  };

  const removeDevice = async (index: number) => {
    const ok = await confirmDlg.ask({
      title: "删除设备",
      description: `确认删除设备 #${index + 1}？`,
      confirmLabel: "删除",
    });
    if (!ok) return;
    onAnswersChange((prev) => {
      const list = Array.isArray(prev.devices) ? [...prev.devices] : [];
      list.splice(index, 1);
      return { ...prev, devices: list };
    });
  };

  const applySlimHospitalPick = (hospital: HospitalSearchOption) => {
    onLinkedHospitalIdChange?.(Number(hospital.id));
    onAnswersChange((prev) => {
      const next = { ...prev };
      const fillIfPresent = (keys: string[], value?: string) => {
        if (!value) return;
        for (const f of fields) {
          if (f.type === "repeat") continue;
          if (keys.includes(f.key) || keys.includes(f.target || "")) {
            if (!next[f.key]) next[f.key] = value;
          }
        }
      };
      fillIfPresent(["province", "hospital.province"], hospital.province);
      fillIfPresent(["city", "hospital.city"], hospital.city);
      fillIfPresent(["district", "hospital.district"], hospital.district);
      fillIfPresent(
        ["region", "hospital.region", "hospital.archive.region"],
        regionLabelFromProvince(hospital.province),
      );
      for (const f of fields) {
        if (f.type === "repeat") continue;
        if (
          (f.key === "level" || f.target === "hospital.level") &&
          !(f.label || "").includes("客户") &&
          hospital.level &&
          !next[f.key]
        ) {
          next[f.key] = hospital.level;
        }
        if ((f.key === "type" || f.target === "hospital.type") && hospital.type && !next[f.key]) {
          next[f.key] = hospital.type;
        }
      }
      return next;
    });
  };

  const requestHospitalPrefill = useCallback(
    async (
      params: { hospitalId?: number; name?: string; province?: string; city?: string },
      mode: PrefillMergeMode,
    ) => {
      if (!assignmentId) return { ok: false as const };
      const seq = ++prefillSeqRef.current;
      const res = await fetchSurveyHospitalPrefill(assignmentId, params);
      if (seq !== prefillSeqRef.current) return { ok: false as const, stale: true };
      if (res.error) return { ok: false as const, error: res.error };
      if (res.ambiguous) {
        setPrefillHint("有多家同名医院，请从列表中选择（含省/市）");
        return { ok: false as const, ambiguous: true };
      }
      if (!res.matched) {
        setPrefillHint(null);
        return { ok: false as const };
      }
      setPrefillHint(null);
      onAnswersChange((prev) => {
        const merged = mergeHospitalPrefillAnswers({
          current: prev,
          incoming: res.answers,
          previousPrefill: lastPrefillRef.current,
          mode,
          fields,
        });
        lastPrefillRef.current = res.answers;
        return merged;
      });
      if (res.hospitalId) onLinkedHospitalIdChange?.(res.hospitalId);
      return { ok: true as const, hospitalId: res.hospitalId };
    },
    [assignmentId, fields, onAnswersChange, onLinkedHospitalIdChange],
  );

  const applyHospitalPick = (hospital: HospitalSearchOption) => {
    if (hospitalBound) return;
    setPrefillHint(null);
    if (!assignmentId) {
      applySlimHospitalPick(hospital);
      return;
    }
    void (async () => {
      const result = await requestHospitalPrefill({ hospitalId: Number(hospital.id) }, "pick");
      if (
        !result.ok &&
        !("stale" in result && result.stale) &&
        !("ambiguous" in result && result.ambiguous)
      ) {
        applySlimHospitalPick(hospital);
      }
    })();
  };

  const lookupHospitalByTypedName = (typedName: string) => {
    if (hospitalBound || !assignmentId || disabled) return;
    const name = typedName.trim();
    if (!name) {
      setPrefillHint(null);
      return;
    }
    const province = provinceFieldKey ? String(answers[provinceFieldKey] || "").trim() : "";
    const city = cityFieldKey ? String(answers[cityFieldKey] || "").trim() : "";
    void requestHospitalPrefill(
      { name, province: province || undefined, city: city || undefined },
      "lookup",
    );
  };

  useEffect(() => {
    if (!assignmentId || !hospitalBound || !linkedHospitalId || disabled) return;
    const key = `${assignmentId}:${linkedHospitalId}`;
    if (boundPrefillDoneRef.current === key) return;
    boundPrefillDoneRef.current = key;
    void requestHospitalPrefill({ hospitalId: linkedHospitalId }, "bound");
  }, [assignmentId, hospitalBound, linkedHospitalId, disabled, requestHospitalPrefill]);

  const setAnswers = onAnswersChange;

  return {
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
    className,
    sections,
    collapsedSections,
    setCollapsedSections,
    answers,
    isFieldDisabled,
    setField,
    lockedSet,
    devicesField,
    disabled,
    addDevice,
    devices,
    removeDevice,
    setDeviceField,
    confirmDlg,
  };
}
export type SurveyAnswersState = ReturnType<typeof useSurveyAnswers>;

import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { useAuth } from "@/lib/auth";
import { useRouter } from "next/navigation";
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  type SurveyTemplate,
  listSurveyTemplates,
  updateSurveyTemplate,
} from "@/features/surveys/templates/api";
import { type CollectableField, listCollectableFields } from "@/features/surveys/catalog";
import { type FieldDraft, emptyFieldDraft } from "@/features/surveys/templates/fieldMapping";
import { type SurveyField, type SurveySchema } from "@/features/surveys/schema";
import { fetchEqaFields } from "@/features/eqa/api";
import { flattenEqaBooleanSubjects } from "@/features/surveys/templates/specialBlocks";
import { normalizeSchema } from "@/features/surveys/templates/schemaRules";

export function useTemplateState() {
  const confirmDlg = useConfirmDialog();
  const { user } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<SurveyTemplate[]>([]);
  const [catalog, setCatalog] = useState<CollectableField[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const [fieldDialogOpen, setFieldDialogOpen] = useState(false);
  const [fieldMode, setFieldMode] = useState<"create" | "edit">("create");
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingOriginalKey, setEditingOriginalKey] = useState<string | null>(null);
  const [fieldDraft, setFieldDraft] = useState<FieldDraft>(emptyFieldDraft(""));

  const [sectionDialogOpen, setSectionDialogOpen] = useState(false);
  const [sectionName, setSectionName] = useState("");
  const [sectionTemplateId, setSectionTemplateId] = useState<string | null>(null);
  const [renamingSection, setRenamingSection] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createDraft, setCreateDraft] = useState({
    title: "",
    code: "",
    description: "",
  });
  const [creating, setCreating] = useState(false);

  /** 编辑已有模板的名称 / 说明 */
  const [metaOpen, setMetaOpen] = useState(false);
  const [metaTemplateId, setMetaTemplateId] = useState<string | null>(null);
  const [metaDraft, setMetaDraft] = useState({ title: "", description: "" });

  /** 特殊块只读说明弹层（替代 window.confirm 删除） */
  const [specialBlockOpen, setSpecialBlockOpen] = useState(false);
  const [specialBlockTemplateId, setSpecialBlockTemplateId] = useState<string | null>(null);
  const [specialBlockField, setSpecialBlockField] = useState<SurveyField | null>(null);
  const [eqaSubjectCatalog, setEqaSubjectCatalog] = useState<{
    national: { code: string; name: string }[];
    provincial: { code: string; name: string }[];
    loading: boolean;
    error: string | null;
  }>({ national: [], provincial: [], loading: false, error: null });

  /** 模板内字段拖拽排序 */
  const [dragFieldKey, setDragFieldKey] = useState<string | null>(null);
  const [dragOverFieldKey, setDragOverFieldKey] = useState<string | null>(null);
  /** 模板内分组拖拽排序 */
  const [dragSectionName, setDragSectionName] = useState<string | null>(null);
  const [dragOverSectionName, setDragOverSectionName] = useState<string | null>(null);

  useEffect(() => {
    if (user && user.role !== "admin") {
      router.replace("/dashboard/surveys/tasks");
    }
  }, [user, router]);

  useEffect(() => {
    if (!specialBlockOpen || (specialBlockField?.type || "").toLowerCase() !== "eqa_block") {
      return;
    }
    let cancelled = false;
    setEqaSubjectCatalog((s) => ({ ...s, loading: true, error: null }));
    (async () => {
      const res = await fetchEqaFields();
      if (cancelled) return;
      if (res.error) {
        setEqaSubjectCatalog({
          national: [],
          provincial: [],
          loading: false,
          error: res.error,
        });
        return;
      }
      const tree = res.data?.items || [];
      setEqaSubjectCatalog({
        national: flattenEqaBooleanSubjects(tree, "scope.national").filter((subject) => subject.status !== "inactive"),
        provincial: flattenEqaBooleanSubjects(tree, "scope.provincial").filter((subject) => subject.status !== "inactive"),
        loading: false,
        error: null,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [specialBlockOpen, specialBlockField]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [res, cat] = await Promise.all([listSurveyTemplates(), listCollectableFields()]);
    if (res.error) setError(res.error);
    else if (cat.error) setError(cat.error);
    setItems(res.items);
    setCatalog(cat.items || []);
    setExpanded((prev) => prev || res.items[0]?.id || null);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user?.role === "admin") load();
  }, [user, load]);

  const editingTemplate = useMemo(
    () => items.find((t) => t.id === editingTemplateId) || null,
    [items, editingTemplateId],
  );

  const sectionOptions = useMemo(() => {
    const base = editingTemplate ? normalizeSchema(editingTemplate.schema).sections || [] : [];
    if (fieldDraft.section && !base.includes(fieldDraft.section)) {
      return [...base, fieldDraft.section];
    }
    return base;
  }, [editingTemplate, fieldDraft.section]);

  const catalogByDomain = useMemo(() => {
    const groups: Record<string, CollectableField[]> = {
      hospital: [],
      assay: [],
      eqa: [],
    };
    for (const f of catalog) {
      const d = f.domain || "hospital";
      if (!groups[d]) groups[d] = [];
      groups[d].push(f);
    }
    return groups;
  }, [catalog]);

  const catalogByTarget = useMemo(() => {
    const m = new Map<string, CollectableField>();
    for (const f of catalog) m.set(f.storageTarget, f);
    return m;
  }, [catalog]);

  const persistSchema = async (
    template: SurveyTemplate,
    nextSchema: SurveySchema,
    extras?: { title?: string; description?: string },
  ): Promise<false | SurveyTemplate> => {
    const schema = normalizeSchema(nextSchema);
    setSaving(true);
    setError(null);
    const res = await updateSurveyTemplate(template.id, {
      title: extras?.title ?? template.title,
      description: extras?.description ?? template.description ?? "",
      schema,
      status: template.status,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return false;
    }
    const saved = res.template!;
    setItems((prev) => prev.map((t) => (t.id === template.id ? saved : t)));
    return saved;
  };

  const [deletingId, setDeletingId] = useState<string | null>(null);
  return {
    confirmDlg,
    user,
    items,
    setItems,
    loading,
    saving,
    error,
    setError,
    expanded,
    setExpanded,
    fieldDialogOpen,
    setFieldDialogOpen,
    fieldMode,
    setFieldMode,
    editingTemplateId,
    setEditingTemplateId,
    editingOriginalKey,
    setEditingOriginalKey,
    fieldDraft,
    setFieldDraft,
    sectionDialogOpen,
    setSectionDialogOpen,
    sectionName,
    setSectionName,
    sectionTemplateId,
    setSectionTemplateId,
    renamingSection,
    setRenamingSection,
    createOpen,
    setCreateOpen,
    createDraft,
    setCreateDraft,
    creating,
    setCreating,
    metaOpen,
    setMetaOpen,
    metaTemplateId,
    setMetaTemplateId,
    metaDraft,
    setMetaDraft,
    specialBlockOpen,
    setSpecialBlockOpen,
    specialBlockTemplateId,
    setSpecialBlockTemplateId,
    specialBlockField,
    setSpecialBlockField,
    eqaSubjectCatalog,
    dragFieldKey,
    setDragFieldKey,
    dragOverFieldKey,
    setDragOverFieldKey,
    dragSectionName,
    setDragSectionName,
    dragOverSectionName,
    setDragOverSectionName,
    load,
    sectionOptions,
    catalogByDomain,
    catalogByTarget,
    persistSchema,
    deletingId,
    setDeletingId,
  };
}
export type TemplateState = ReturnType<typeof useTemplateState>;

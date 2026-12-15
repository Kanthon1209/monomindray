import { useTemplateState } from "./useTemplateState";
import { templateActions } from "./templateActions";
import { fieldActions } from "./fieldActions";
import { blockActions } from "./blockActions";
import { sectionActions } from "./sectionActions";

export function useTemplateManager() {
  const state = useTemplateState();
  return {
    ...state,
    ...templateActions(state),
    ...fieldActions(state),
    ...blockActions(state),
    ...sectionActions(state),
  };
}
export type TemplateManager = ReturnType<typeof useTemplateManager>;

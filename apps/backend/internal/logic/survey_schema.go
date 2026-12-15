package logic

import (
	"encoding/json"
	"strings"
)

// filterPrefillBySchema keeps only keys declared in the template schema.
// devices[] is injected only when the schema has a repeat field named "devices".
func filterPrefillBySchema(schemaJSON json.RawMessage, prefill map[string]any) map[string]any {
	keys := schemaFieldKeySet(schemaJSON)
	out := map[string]any{}
	if len(keys) == 0 {
		// No fields declared: do not dump hospital columns into answers.
		if schemaHasDevicesRepeat(schemaJSON) {
			out["devices"] = []any{}
		}
		return out
	}
	for k, v := range prefill {
		if _, ok := keys[k]; ok {
			out[k] = v
		}
	}
	if schemaHasDevicesRepeat(schemaJSON) {
		if _, ok := out["devices"]; !ok {
			out["devices"] = []any{}
		}
	}
	return out
}

// pruneAnswersToSchema drops answer keys that are not part of the template schema,
// so collectors / review UI never see hospital-prefill leftovers from other templates.
func pruneAnswersToSchema(schemaJSON json.RawMessage, answers map[string]any) map[string]any {
	keys := schemaFieldKeySet(schemaJSON)
	if len(keys) == 0 {
		return map[string]any{}
	}
	out := map[string]any{}
	for k, v := range answers {
		if _, ok := keys[k]; ok {
			out[k] = v
		}
	}
	return out
}

type schemaFieldMeta struct {
	Key           string `json:"key"`
	Type          string `json:"type"`
	Default       string `json:"default"`
	Locked        bool   `json:"locked"`
	Target        string `json:"target"`
	Label         string `json:"label"`
	OptionsSource string `json:"optionsSource"`
}

func parseSchemaFields(schemaJSON json.RawMessage) []schemaFieldMeta {
	var schema struct {
		Fields []schemaFieldMeta `json:"fields"`
	}
	if len(schemaJSON) > 0 {
		_ = json.Unmarshal(schemaJSON, &schema)
	}
	return schema.Fields
}

func schemaFieldKeySet(schemaJSON json.RawMessage) map[string]struct{} {
	out := map[string]struct{}{}
	for _, f := range parseSchemaFields(schemaJSON) {
		k := strings.TrimSpace(f.Key)
		if k != "" {
			out[k] = struct{}{}
		}
	}
	return out
}

func schemaTargetSet(schemaJSON json.RawMessage) map[string]struct{} {
	out := map[string]struct{}{}
	for _, f := range parseSchemaFields(schemaJSON) {
		t := strings.TrimSpace(f.Target)
		if t != "" {
			out[t] = struct{}{}
		}
		if strings.EqualFold(strings.TrimSpace(f.Type), "repeat") {
			// nested targets not in schemaFieldMeta; ignore — repeat child
			// targets are validated against the active catalog on create/update.
		}
	}
	return out
}

func schemaHasDevicesRepeat(schemaJSON json.RawMessage) bool {
	for _, f := range parseSchemaFields(schemaJSON) {
		if strings.EqualFold(strings.TrimSpace(f.Type), "repeat") &&
			strings.TrimSpace(f.Key) == "devices" {
			return true
		}
	}
	return false
}

func mergeTemplateDefaults(schemaJSON json.RawMessage, campaignDefaults map[string]string) map[string]string {
	out := map[string]string{}
	for _, f := range parseSchemaFields(schemaJSON) {
		d := strings.TrimSpace(f.Default)
		if d != "" {
			out[f.Key] = d
		}
	}
	for k, v := range campaignDefaults {
		v = strings.TrimSpace(v)
		if v == "" {
			continue
		}
		out[k] = v
	}
	return out
}

func mergeTemplateLocked(schemaJSON json.RawMessage, campaignLocked []string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0)
	for _, f := range parseSchemaFields(schemaJSON) {
		if f.Locked && strings.TrimSpace(f.Key) != "" {
			if _, ok := seen[f.Key]; !ok {
				seen[f.Key] = struct{}{}
				out = append(out, f.Key)
			}
		}
	}
	for _, k := range uniqueStrings(campaignLocked) {
		if _, ok := seen[k]; ok {
			continue
		}
		seen[k] = struct{}{}
		out = append(out, k)
	}
	return out
}

func effectiveLockedKeys(schemaJSON json.RawMessage, campaignLocked []string) []string {
	return mergeTemplateLocked(schemaJSON, campaignLocked)
}

// mergePrefillAnswers: template default < campaign default < saved answers.
func mergePrefillAnswers(schemaJSON json.RawMessage, campaignDefaults map[string]string, saved map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range mergeTemplateDefaults(schemaJSON, campaignDefaults) {
		out[k] = v
	}
	for k, v := range saved {
		out[k] = v
	}
	if schemaHasDevicesRepeat(schemaJSON) {
		if _, ok := out["devices"]; !ok {
			out["devices"] = []any{}
		}
	}
	return out
}

func applyLockedAnswers(schemaJSON json.RawMessage, campaignDefaults map[string]string, campaignLocked []string, answers map[string]any) map[string]any {
	prefill := mergeTemplateDefaults(schemaJSON, campaignDefaults)
	lockedSet := map[string]struct{}{}
	for _, k := range effectiveLockedKeys(schemaJSON, campaignLocked) {
		lockedSet[k] = struct{}{}
	}
	out := map[string]any{}
	for k, v := range answers {
		out[k] = v
	}
	for k := range lockedSet {
		if v, ok := prefill[k]; ok {
			out[k] = v
		}
	}
	return out
}

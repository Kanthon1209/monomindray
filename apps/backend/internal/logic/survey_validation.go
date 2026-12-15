package logic

import (
	"encoding/json"
	"fmt"
	"strings"
)

type surveySchemaField struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Required bool   `json:"required"`
	Target   string `json:"target"`
	Type     string `json:"type"`
}

// validateSurveySchemaFields requires every collectable field to map to an active
// collectable_fields.storage_target. Unmapped / invented targets are rejected.
// allowTargets grandfathers storage targets already present on an existing template
// (e.g. fields later marked is_active=false) so metadata edits like device_block
// subFieldOrder can still be saved.
func (l *SurveyLogic) validateSurveySchemaFields(schemaBytes []byte, allowTargets map[string]struct{}) error {
	if len(schemaBytes) == 0 {
		return nil
	}
	var parsed struct {
		Fields []struct {
			Key           string `json:"key"`
			Label         string `json:"label"`
			Type          string `json:"type"`
			Target        string `json:"target"`
			OptionsSource string `json:"optionsSource"`
			Fields        []struct {
				Key    string `json:"key"`
				Label  string `json:"label"`
				Type   string `json:"type"`
				Target string `json:"target"`
			} `json:"fields"`
		} `json:"fields"`
	}
	if err := json.Unmarshal(schemaBytes, &parsed); err != nil {
		return NewCodeError(400, "schema 解析失败")
	}
	catalog, err := l.svcCtx.CollectableFieldModel.ActiveTargetSet(l.ctx)
	if err != nil {
		l.Errorf("load collectable fields: %v", err)
		return ErrInternal
	}
	seen := map[string]struct{}{}
	check := func(key, label, typ, target string) error {
		key = strings.TrimSpace(key)
		label = strings.TrimSpace(label)
		if key == "" || label == "" {
			return NewCodeError(400, "每个字段都需要 key 与 label")
		}
		if _, ok := seen[key]; ok {
			return NewCodeError(400, "字段 key 重复："+key)
		}
		seen[key] = struct{}{}
		if key == "devices" && !strings.EqualFold(strings.TrimSpace(typ), "repeat") &&
			!strings.EqualFold(strings.TrimSpace(typ), "string_array") &&
			!strings.EqualFold(strings.TrimSpace(typ), "device_block") {
			return NewCodeError(400, "字段 key「devices」仅可用于设备列表块、可重复组或多选数组")
		}
		typNorm := strings.ToLower(strings.TrimSpace(typ))
		if typNorm == "repeat" || typNorm == "eqa_block" || typNorm == "assay_block" || typNorm == "device_block" {
			return nil
		}
		target = strings.TrimSpace(target)
		if target == "" {
			return NewCodeError(400, "字段「"+label+"」必须绑定到系统字段目录中的 storage_target")
		}
		if _, ok := catalog[target]; !ok {
			if _, allowed := allowTargets[target]; !allowed {
				return NewCodeError(400, "字段「"+label+"」的映射「"+target+"」不在可采集字段目录中")
			}
		}
		return nil
	}
	hasIdentity := false
	hasDependentBlock := false
	for _, f := range parsed.Fields {
		if err := check(f.Key, f.Label, f.Type, f.Target); err != nil {
			return err
		}
		typNorm := strings.ToLower(strings.TrimSpace(f.Type))
		if typNorm == "eqa_block" || typNorm == "assay_block" || typNorm == "device_block" {
			hasDependentBlock = true
		} else if isHospitalNameSchemaField(schemaFieldMeta{
			Key:           f.Key,
			Label:         f.Label,
			Type:          f.Type,
			Target:        f.Target,
			OptionsSource: f.OptionsSource,
		}) {
			hasIdentity = true
		}
		if strings.EqualFold(strings.TrimSpace(f.Type), "repeat") {
			if len(f.Fields) == 0 {
				return NewCodeError(400, "可重复组「"+strings.TrimSpace(f.Label)+"」至少需要一个子字段")
			}
			for _, c := range f.Fields {
				if err := check(c.Key, c.Label, c.Type, c.Target); err != nil {
					return err
				}
			}
		}
	}
	if hasDependentBlock && !hasIdentity {
		return NewCodeError(400, "设备列表 / 检测项目 / 室间质评属于客户（医院）属性，请先添加「医院名称」字段（绑定 hospital.name）再保存")
	}
	return nil
}

func validateRequiredAnswers(schemaJSON json.RawMessage, answers map[string]any) error {
	var schema struct {
		Fields []struct {
			Key              string   `json:"key"`
			Label            string   `json:"label"`
			Required         bool     `json:"required"`
			Type             string   `json:"type"`
			SubFieldRequired []string `json:"subFieldRequired"`
			// present vs absent: distinguish unset (defaults) from explicit empty.
			rawSubFieldRequired json.RawMessage `json:"-"`
			Fields              []struct {
				Key      string `json:"key"`
				Label    string `json:"label"`
				Required bool   `json:"required"`
			} `json:"fields"`
		} `json:"fields"`
	}
	if len(schemaJSON) > 0 {
		_ = json.Unmarshal(schemaJSON, &schema)
		// Second pass: detect whether subFieldRequired was present on each device_block.
		var raw struct {
			Fields []json.RawMessage `json:"fields"`
		}
		_ = json.Unmarshal(schemaJSON, &raw)
		for i := range schema.Fields {
			if i >= len(raw.Fields) {
				break
			}
			var probe map[string]json.RawMessage
			if json.Unmarshal(raw.Fields[i], &probe) == nil {
				if v, ok := probe["subFieldRequired"]; ok {
					schema.Fields[i].rawSubFieldRequired = v
				}
			}
		}
	}
	missing := make([]string, 0)
	for _, f := range schema.Fields {
		label := f.Label
		if label == "" {
			label = f.Key
		}
		if strings.EqualFold(f.Type, "device_block") {
			rows := extractDeviceAnswers(answers[f.Key])
			if len(rows) == 0 {
				continue
			}
			reqKeys := deviceBlockRequiredKeys(f.SubFieldRequired, f.rawSubFieldRequired != nil)
			for i, row := range rows {
				for _, rk := range reqKeys {
					if !devicePropFilled(row, rk) {
						missing = append(missing, fmt.Sprintf("%s#%d.%s", label, i+1, devicePropLabel(rk)))
					}
				}
			}
			continue
		}
		if !f.Required {
			continue
		}
		if strings.EqualFold(f.Type, "eqa_block") {
			// EQA block: neither/both/one scope is valid; no required scalar.
			continue
		}
		if strings.EqualFold(f.Type, "assay_block") {
			continue
		}
		if strings.EqualFold(f.Type, "repeat") {
			rows := extractDeviceAnswers(answers[f.Key])
			if len(rows) == 0 {
				missing = append(missing, label)
				continue
			}
			for i, row := range rows {
				for _, child := range f.Fields {
					if !child.Required {
						continue
					}
					if anyToString(row[child.Key]) == "" {
						cl := child.Label
						if cl == "" {
							cl = child.Key
						}
						missing = append(missing, fmt.Sprintf("%s#%d.%s", label, i+1, cl))
					}
				}
			}
			continue
		}
		if answerString(answers, f.Key) == "" {
			missing = append(missing, label)
		}
	}
	if len(missing) > 0 {
		return NewCodeError(400, "请填写必填项："+strings.Join(missing, "、"))
	}
	return nil
}

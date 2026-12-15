package logic

import (
	"encoding/json"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func (l *EqaLogic) EnsureEqaTemplate() (*types.SurveyTemplateResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	const code = "eqa_participation"
	existing, err := l.svcCtx.SurveyModel.FindTemplateByCode(l.ctx, code)
	if err != nil {
		return nil, ErrInternal
	}
	schema, err := l.buildEqaSchema()
	if err != nil {
		return nil, err
	}
	if existing != nil {
		t, err := l.svcCtx.SurveyModel.UpdateTemplate(l.ctx, existing.Id, "室间质评参评采集", "EQA 复合块：国考/省考可选，科目来自字段注册表", "active", schema, true)
		if err != nil {
			return nil, ErrInternal
		}
		return &types.SurveyTemplateResponse{Template: toSurveyTemplateInfo(t)}, nil
	}
	t, err := l.svcCtx.SurveyModel.CreateTemplate(l.ctx, &model.SurveyTemplate{
		Code: code, Title: "室间质评参评采集", Description: "EQA 复合块：国考/省考可选，科目来自字段注册表",
		Schema: schema, Status: "active", CreatedBy: &uid,
	})
	if err != nil {
		l.Errorf("insert template: %v", err)
		return nil, ErrInternal
	}
	return &types.SurveyTemplateResponse{Template: toSurveyTemplateInfo(t)}, nil
}

func (l *EqaLogic) buildEqaSchema() (json.RawMessage, error) {
	levelOptions := []string{"V1", "V2", "V3", "非V"}
	if cf, err := l.svcCtx.CollectableFieldModel.FindByStorageTarget(l.ctx, "hospital.attributes.customer_level"); err == nil && cf != nil {
		var enums []string
		if json.Unmarshal(cf.EnumValues, &enums) == nil && len(enums) > 0 {
			levelOptions = enums
		}
	}

	type field struct {
		Key              string   `json:"key"`
		Label            string   `json:"label"`
		Section          string   `json:"section"`
		Type             string   `json:"type"`
		Target           string   `json:"target"`
		Required         bool     `json:"required"`
		Options          []string `json:"options,omitempty"`
		OptionsSource    string   `json:"optionsSource,omitempty"`
		EnableNational   *bool    `json:"enableNational,omitempty"`
		EnableProvincial *bool    `json:"enableProvincial,omitempty"`
	}
	enNat, enProv := true, true
	fields := []field{
		{
			Key: "hospital_name", Label: "医院名称", Section: "基本信息", Type: "text",
			Target: "hospital.name", Required: true, OptionsSource: "hospitals",
		},
		{
			Key: "customer_level", Label: "客户等级", Section: "基本信息", Type: "enum",
			Target: "hospital.attributes.customer_level", Options: levelOptions,
		},
		{
			Key: "eqa", Label: "室间质评", Section: "室间质评", Type: "eqa_block",
			Target: "eqa.block", EnableNational: &enNat, EnableProvincial: &enProv,
		},
	}
	payload := map[string]any{
		"fields":   fields,
		"sections": []string{"基本信息", "室间质评"},
	}
	b, err := json.Marshal(payload)
	return json.RawMessage(b), err
}

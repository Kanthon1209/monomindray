package logic

import (
	"encoding/json"
	"fmt"
	"strings"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func (l *SurveyLogic) ListTemplates() (*types.ListSurveyTemplatesResponse, error) {
	if err := requireAdminCtx(l.ctx); err != nil {
		return nil, err
	}
	items, err := l.svcCtx.SurveyModel.ListTemplates(l.ctx, true) // active only — archived stay for existing campaigns
	if err != nil {
		l.Errorf("list templates: %v", err)
		return nil, ErrInternal
	}
	out := make([]types.SurveyTemplateInfo, 0, len(items))
	for i := range items {
		out = append(out, toSurveyTemplateInfo(&items[i]))
	}
	return &types.ListSurveyTemplatesResponse{Items: out}, nil
}

func (l *SurveyLogic) GetTemplate(id int64) (*types.SurveyTemplateResponse, error) {
	if err := requireAdminCtx(l.ctx); err != nil {
		return nil, err
	}
	t, err := l.svcCtx.SurveyModel.FindTemplateById(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	if t == nil {
		return nil, NewCodeError(404, "模板不存在")
	}
	return &types.SurveyTemplateResponse{Template: toSurveyTemplateInfo(t)}, nil
}

func (l *SurveyLogic) CreateTemplate(req *types.CreateSurveyTemplateRequest) (*types.SurveyTemplateResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}

	code := strings.TrimSpace(req.Code)
	title := strings.TrimSpace(req.Title)
	if code == "" || title == "" {
		return nil, NewCodeError(400, "请填写模板编码与标题")
	}
	for _, r := range code {
		ok := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-'
		if !ok {
			return nil, NewCodeError(400, "编码仅支持字母、数字、下划线与短横线")
		}
	}
	if len(code) > 64 {
		return nil, NewCodeError(400, "编码最长 64 字符")
	}

	existing, err := l.svcCtx.SurveyModel.FindTemplateByCode(l.ctx, code)
	if err != nil {
		return nil, ErrInternal
	}
	if existing != nil {
		return nil, NewCodeError(409, "模板编码已存在")
	}

	schemaBytes, err := marshalSchemaMap(req.Schema)
	if err != nil {
		return nil, NewCodeError(400, "schema 不是合法 JSON")
	}
	if len(schemaBytes) == 0 {
		schemaBytes = []byte(`{"fields":[],"sections":["未分组"]}`)
	}
	if err := l.validateSurveySchemaFields(schemaBytes, nil); err != nil {
		return nil, err
	}

	status := strings.TrimSpace(req.Status)
	if status == "" {
		status = "active"
	}
	if status != "active" && status != "archived" {
		return nil, NewCodeError(400, "状态无效")
	}

	createdBy := uid
	created, err := l.svcCtx.SurveyModel.CreateTemplate(l.ctx, &model.SurveyTemplate{
		Code:        code,
		Title:       title,
		Description: strings.TrimSpace(req.Description),
		Schema:      json.RawMessage(schemaBytes),
		Status:      status,
		CreatedBy:   &createdBy,
	})
	if err != nil {
		l.Errorf("create template: %v", err)
		return nil, ErrInternal
	}
	return &types.SurveyTemplateResponse{Template: toSurveyTemplateInfo(created)}, nil
}

func (l *SurveyLogic) UpdateTemplate(id int64, req *types.UpdateSurveyTemplateRequest) (*types.SurveyTemplateResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	existing, err := l.svcCtx.SurveyModel.FindTemplateById(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	if existing == nil {
		return nil, NewCodeError(404, "模板不存在")
	}

	title := strings.TrimSpace(req.Title)
	if title == "" {
		title = existing.Title
	}
	if req.Schema == nil {
		return nil, NewCodeError(400, "请提供模板字段 schema")
	}
	schemaBytes, err := marshalSchemaMap(req.Schema)
	if err != nil {
		return nil, NewCodeError(400, "schema 不是合法 JSON")
	}
	if err := l.validateSurveySchemaFields(schemaBytes, schemaTargetSet(existing.Schema)); err != nil {
		return nil, err
	}

	status := strings.TrimSpace(req.Status)
	if status == "" {
		status = existing.Status
	}
	if status != "active" && status != "archived" {
		return nil, NewCodeError(400, "状态无效")
	}

	updated, err := l.svcCtx.SurveyModel.UpdateTemplate(
		l.ctx, id, title, req.Description, status, json.RawMessage(schemaBytes), true,
	)
	if err != nil {
		l.Errorf("update template: %v", err)
		return nil, ErrInternal
	}
	if updated == nil {
		return nil, NewCodeError(404, "模板不存在")
	}
	return &types.SurveyTemplateResponse{Template: toSurveyTemplateInfo(updated)}, nil
}

func (l *SurveyLogic) ArchiveTemplate(id int64, force bool) (*types.SurveyTemplateResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	existing, err := l.svcCtx.SurveyModel.FindTemplateById(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	if existing == nil {
		return nil, NewCodeError(404, "模板不存在")
	}
	if existing.Status == "archived" {
		return &types.SurveyTemplateResponse{Template: toSurveyTemplateInfo(existing)}, nil
	}

	activeN, err := l.svcCtx.SurveyModel.CountCampaignsByTemplate(l.ctx, id, []string{"draft", "active"})
	if err != nil {
		l.Errorf("count campaigns by template: %v", err)
		return nil, ErrInternal
	}
	if activeN > 0 && !force {
		return nil, NewCodeError(409, fmt.Sprintf(
			"仍有 %d 个进行中的发放引用此模板。归档后无法再新建发放，已有任务不受影响。确认后可强制归档。",
			activeN,
		))
	}

	updated, err := l.svcCtx.SurveyModel.ArchiveTemplate(l.ctx, id)
	if err != nil {
		l.Errorf("archive template: %v", err)
		return nil, ErrInternal
	}
	if updated == nil {
		return nil, NewCodeError(404, "模板不存在")
	}
	return &types.SurveyTemplateResponse{Template: toSurveyTemplateInfo(updated)}, nil
}

// go-zero httpx cannot bind JSON objects into json.RawMessage; requests use map[string]any.
func marshalSchemaMap(schema map[string]any) ([]byte, error) {
	if schema == nil {
		return nil, nil
	}
	return json.Marshal(schema)
}

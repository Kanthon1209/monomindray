package logic

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/svc"
	"mindray/internal/types"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/zeromicro/go-zero/core/logx"
)

type SurveyLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSurveyLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SurveyLogic {
	return &SurveyLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}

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

func (l *SurveyLogic) CreateCampaign(req *types.CreateSurveyCampaignRequest) (*types.SurveyCampaignResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	title := strings.TrimSpace(req.Title)
	if title == "" || req.TemplateId <= 0 {
		return nil, NewCodeError(400, "请填写标题并选择模板")
	}

	mode := strings.TrimSpace(req.DistributionMode)
	if mode == "" {
		mode = "hospital"
	}
	if mode != "hospital" && mode != "collector_open" {
		return nil, NewCodeError(400, "发放方式无效")
	}

	tpl, err := l.svcCtx.SurveyModel.FindTemplateById(l.ctx, req.TemplateId)
	if err != nil {
		return nil, ErrInternal
	}
	if tpl == nil || tpl.Status != "active" {
		return nil, NewCodeError(400, "模板不可用")
	}
	if len(schemaFieldKeySet(tpl.Schema)) == 0 {
		return nil, NewCodeError(400, "模板没有字段，请先在模板中添加字段再发放")
	}

	var dueAt *time.Time
	if strings.TrimSpace(req.DueAt) != "" {
		t, err := parseDueAt(strings.TrimSpace(req.DueAt))
		if err != nil {
			return nil, NewCodeError(400, "截止时间格式无效")
		}
		dueAt = &t
	}

	c := &model.SurveyCampaign{
		TemplateId:       req.TemplateId,
		Title:            title,
		Description:      strings.TrimSpace(req.Description),
		DueAt:            dueAt,
		Status:           "active",
		CreatedBy:        ptrInt64(uid),
		Defaults:         normalizeStringMap(req.Defaults),
		LockedKeys:       uniqueStrings(req.LockedKeys),
		DistributionMode: mode,
	}
	c.Defaults = mergeTemplateDefaults(tpl.Schema, c.Defaults)
	c.LockedKeys = mergeTemplateLocked(tpl.Schema, c.LockedKeys)

	var specs []model.SurveyAssignmentSpec

	if mode == "collector_open" {
		assigneeIDs := uniqueInt64(req.AssigneeIds)
		if req.AssigneeId > 0 {
			assigneeIDs = uniqueInt64(append(assigneeIDs, req.AssigneeId))
		}
		if len(assigneeIDs) == 0 {
			return nil, NewCodeError(400, "请至少选择一名采集员")
		}
		// Do NOT lock hospital name — collector picks via typeahead.
		for _, aid := range assigneeIDs {
			u, err := l.svcCtx.UserModel.FindById(l.ctx, aid)
			if err != nil {
				return nil, ErrInternal
			}
			if u == nil || u.Status != model.StatusApproved {
				return nil, NewCodeError(400, fmt.Sprintf("采集员不存在或未通过审核: %d", aid))
			}
			specs = append(specs, model.SurveyAssignmentSpec{
				AssigneeID: aid,
				HospitalID: 0,
				Prefill:    map[string]any{},
			})
		}
	} else {
		assigneeID := req.AssigneeId
		hospitalIDs := uniqueInt64(req.HospitalIds)
		if assigneeID <= 0 && len(req.AssigneeIds) == 1 {
			assigneeID = req.AssigneeIds[0]
		}
		if assigneeID <= 0 {
			return nil, NewCodeError(400, "请选择一名采集员")
		}
		if len(hospitalIDs) == 0 {
			return nil, NewCodeError(400, "请至少选择一家医院")
		}
		u, err := l.svcCtx.UserModel.FindById(l.ctx, assigneeID)
		if err != nil {
			return nil, ErrInternal
		}
		if u == nil || u.Status != model.StatusApproved {
			return nil, NewCodeError(400, "采集员不存在或未通过审核")
		}
		// Bound hospital ⇒ lock customer/hospital name fields so collectors cannot retarget.
		c.LockedKeys = uniqueStrings(append(c.LockedKeys, hospitalNameFieldKeys(tpl.Schema)...))
		specs = make([]model.SurveyAssignmentSpec, 0, len(hospitalIDs))
		for _, hid := range hospitalIDs {
			h, err := l.svcCtx.HospitalModel.FindById(l.ctx, hid)
			if err != nil {
				return nil, ErrInternal
			}
			if h == nil {
				return nil, NewCodeError(400, fmt.Sprintf("医院不存在: %d", hid))
			}
			prefill, err := l.schemaAnswersFromHospital(tpl.Schema, h)
			if err != nil {
				l.Errorf("campaign prefill hospital %d: %v", hid, err)
				return nil, ErrInternal
			}
			specs = append(specs, model.SurveyAssignmentSpec{
				AssigneeID: assigneeID,
				HospitalID: hid,
				Prefill:    prefill,
			})
		}
	}

	id, err := l.svcCtx.SurveyModel.CreateCampaignWithAssignments(l.ctx, c, specs)
	if err != nil {
		l.Errorf("create campaign: %v", err)
		return nil, ErrInternal
	}
	return l.GetCampaign(id)
}

func (l *SurveyLogic) ListCampaigns(req *types.ListSurveyCampaignsRequest) (*types.ListSurveyCampaignsResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	page, size := req.Page, req.PageSize
	if page <= 0 {
		page = 1
	}
	if size <= 0 {
		size = 50
	}
	items, total, err := l.svcCtx.SurveyModel.ListCampaigns(l.ctx, model.SurveyCampaignFilter{
		Status: req.Status, Limit: size, Offset: (page - 1) * size,
	})
	if err != nil {
		return nil, ErrInternal
	}
	out := make([]types.SurveyCampaignInfo, 0, len(items))
	for i := range items {
		out = append(out, toSurveyCampaignInfo(&items[i], nil))
	}
	return &types.ListSurveyCampaignsResponse{Total: total, Items: out}, nil
}

func (l *SurveyLogic) ListCollectorProgress() (*types.ListCollectorProgressResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	items, err := l.svcCtx.SurveyModel.ListCollectorProgress(l.ctx)
	if err != nil {
		return nil, ErrInternal
	}
	out := make([]types.CollectorProgressItem, 0, len(items))
	for _, it := range items {
		camps := make([]types.CollectorProgressCampaign, 0, len(it.Campaigns))
		for _, c := range it.Campaigns {
			camps = append(camps, types.CollectorProgressCampaign{
				CampaignId: c.CampaignId, CampaignTitle: c.CampaignTitle, CampaignStatus: c.CampaignStatus,
				AssignedCount: c.AssignedCount, SubmittedCount: c.SubmittedCount,
				PendingReviewCount: c.PendingReviewCount, ApprovedCount: c.ApprovedCount,
				RejectedCount: c.RejectedCount, InProgressCount: c.InProgressCount,
				OpenSlotCount: c.OpenSlotCount,
			})
		}
		out = append(out, types.CollectorProgressItem{
			UserId: it.UserId, Name: it.Name, Email: it.Email,
			AssignedCount: it.AssignedCount, SubmittedCount: it.SubmittedCount,
			PendingReviewCount: it.PendingReviewCount, ApprovedCount: it.ApprovedCount,
			RejectedCount: it.RejectedCount, InProgressCount: it.InProgressCount,
			OpenSlotCount: it.OpenSlotCount, Campaigns: camps,
		})
	}
	return &types.ListCollectorProgressResponse{Items: out}, nil
}

func (l *SurveyLogic) ListCollectorProgressExport() (*types.ListCollectorProgressExportResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	items, details, err := l.svcCtx.SurveyModel.ListCollectorProgressExport(l.ctx)
	if err != nil {
		return nil, ErrInternal
	}
	out := make([]types.CollectorProgressItem, 0, len(items))
	for _, it := range items {
		camps := make([]types.CollectorProgressCampaign, 0, len(it.Campaigns))
		for _, c := range it.Campaigns {
			camps = append(camps, types.CollectorProgressCampaign{
				CampaignId: c.CampaignId, CampaignTitle: c.CampaignTitle, CampaignStatus: c.CampaignStatus,
				AssignedCount: c.AssignedCount, SubmittedCount: c.SubmittedCount,
				PendingReviewCount: c.PendingReviewCount, ApprovedCount: c.ApprovedCount,
				RejectedCount: c.RejectedCount, InProgressCount: c.InProgressCount,
				OpenSlotCount: c.OpenSlotCount,
			})
		}
		out = append(out, types.CollectorProgressItem{
			UserId: it.UserId, Name: it.Name, Email: it.Email,
			AssignedCount: it.AssignedCount, SubmittedCount: it.SubmittedCount,
			PendingReviewCount: it.PendingReviewCount, ApprovedCount: it.ApprovedCount,
			RejectedCount: it.RejectedCount, InProgressCount: it.InProgressCount,
			OpenSlotCount: it.OpenSlotCount, Campaigns: camps,
		})
	}
	detOut := make([]types.CollectorProgressDetail, 0, len(details))
	for _, d := range details {
		row := types.CollectorProgressDetail{
			AssignmentId: d.AssignmentId, UserId: d.UserId, Name: d.Name, Email: d.Email,
			CampaignId: d.CampaignId, CampaignTitle: d.CampaignTitle, TemplateTitle: d.TemplateTitle,
			HospitalName: d.HospitalName, Progress: d.Progress, ReviewStatus: d.ReviewStatus,
		}
		if d.SubmittedAt != nil {
			row.SubmittedAt = formatTime(*d.SubmittedAt)
		}
		if d.ReviewedAt != nil {
			row.ReviewedAt = formatTime(*d.ReviewedAt)
		}
		detOut = append(detOut, row)
	}
	return &types.ListCollectorProgressExportResponse{Items: out, Details: detOut}, nil
}

func (l *SurveyLogic) GetCampaign(id int64) (*types.SurveyCampaignResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	c, err := l.svcCtx.SurveyModel.FindCampaignById(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	if c == nil {
		return nil, NewCodeError(404, "发放不存在")
	}
	assigns, err := l.svcCtx.SurveyModel.ListAssignmentsByCampaign(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	briefs := make([]types.SurveyAssignmentBrief, 0, len(assigns))
	for i := range assigns {
		briefs = append(briefs, types.SurveyAssignmentBrief{
			Id: assigns[i].Id, AssigneeId: assigns[i].AssigneeId,
			AssigneeName: assigns[i].AssigneeName, AssigneeEmail: assigns[i].AssigneeEmail,
			HospitalId: assigns[i].HospitalId, HospitalName: assigns[i].HospitalName,
			Status: assigns[i].Status, SubmissionId: assigns[i].SubmissionId,
			SubmissionStatus: assigns[i].SubmissionStatus,
		})
	}
	return &types.SurveyCampaignResponse{Campaign: toSurveyCampaignInfo(c, briefs)}, nil
}

func (l *SurveyLogic) CloseCampaign(id int64) (*types.SurveyCampaignResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	if err := l.svcCtx.SurveyModel.CloseCampaign(l.ctx, id); err != nil {
		if err == pgx.ErrNoRows {
			return nil, NewCodeError(404, "发放不存在")
		}
		return nil, ErrInternal
	}
	return l.GetCampaign(id)
}

func (l *SurveyLogic) DeleteCampaign(id int64) error {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return err
	}
	existing, err := l.svcCtx.SurveyModel.FindCampaignById(l.ctx, id)
	if err != nil {
		l.Errorf("find campaign: %v", err)
		return ErrInternal
	}
	if existing == nil {
		return NewCodeError(404, "发放不存在")
	}
	if err := l.svcCtx.SurveyModel.DeleteCampaign(l.ctx, id); err != nil {
		if err == pgx.ErrNoRows {
			return NewCodeError(404, "发放不存在")
		}
		l.Errorf("delete campaign: %v", err)
		return ErrInternal
	}
	return nil
}

func (l *SurveyLogic) ListMyAssignments(req *types.ListMySurveyAssignmentsRequest) (*types.ListMySurveyAssignmentsResponse, error) {
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	page, size := req.Page, req.PageSize
	if page <= 0 {
		page = 1
	}
	if size <= 0 {
		size = 50
	}
	items, total, err := l.svcCtx.SurveyModel.ListAssignments(l.ctx, model.SurveyAssignmentFilter{
		AssigneeId: uid, Status: req.Status, Limit: size, Offset: (page - 1) * size,
	})
	if err != nil {
		return nil, ErrInternal
	}
	out := make([]types.SurveyAssignmentInfo, 0, len(items))
	for i := range items {
		out = append(out, toSurveyAssignmentInfo(&items[i], nil, ""))
	}
	return &types.ListMySurveyAssignmentsResponse{Total: total, Items: out}, nil
}

func (l *SurveyLogic) GetMyAssignment(id int64) (*types.SurveyAssignmentResponse, error) {
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	a, err := l.svcCtx.SurveyModel.FindAssignmentById(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	if a == nil {
		return nil, NewCodeError(404, "任务不存在")
	}
	if a.AssigneeId != uid && authx.RoleFromCtx(l.ctx) != "admin" {
		return nil, ErrForbidden
	}
	var answers map[string]any
	var note string
	if sub, err := l.svcCtx.SurveyModel.FindSubmissionByAssignment(l.ctx, id); err != nil {
		return nil, ErrInternal
	} else if sub != nil {
		answers = sub.Answers
		note = sub.ReviewNote
	}
	answers = mergePrefillAnswers(a.Schema, a.CampaignDefaults, answers)
	locked := assignmentEffectiveLockedKeys(a)
	answers = applyLockedAnswers(a.Schema, a.CampaignDefaults, locked, answers)
	answers = forceAssignedHospitalAnswers(a, answers)
	answers = pruneAnswersToSchema(a.Schema, answers)
	info := toSurveyAssignmentInfo(a, answers, note)
	info.LockedKeys = locked
	return &types.SurveyAssignmentResponse{Assignment: info}, nil
}

func (l *SurveyLogic) SaveDraft(id int64, req *types.SaveSurveyAnswersRequest) (*types.SurveySubmissionResponse, error) {
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	a, err := l.ensureAssignee(id, uid)
	if err != nil {
		return nil, err
	}
	locked := assignmentEffectiveLockedKeys(a)
	answers := applyLockedAnswers(a.Schema, a.CampaignDefaults, locked, normalizeAnswers(req.Answers))
	answers = forceAssignedHospitalAnswers(a, answers)
	answers = pruneAnswersToSchema(a.Schema, answers)
	hid, err := l.resolveSubmissionHospitalID(a, req.HospitalId, answers)
	if err != nil {
		return nil, err
	}
	sub, err := l.svcCtx.SurveyModel.UpsertDraft(l.ctx, id, uid, answers, hid)
	if err != nil {
		if strings.Contains(err.Error(), "locked") {
			return nil, NewCodeError(409, "答卷已提交或已通过，无法再存草稿")
		}
		l.Errorf("save draft: %v", err)
		return nil, ErrInternal
	}
	return &types.SurveySubmissionResponse{Submission: toSurveySubmissionInfo(sub)}, nil
}

func (l *SurveyLogic) Submit(id int64, req *types.SaveSurveyAnswersRequest) (*types.SurveySubmissionResponse, error) {
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	a, err := l.ensureAssignee(id, uid)
	if err != nil {
		return nil, err
	}
	if a.CampaignStatus == "closed" {
		return nil, NewCodeError(400, "该发放已关闭，无法提交")
	}
	locked := assignmentEffectiveLockedKeys(a)
	answers := applyLockedAnswers(a.Schema, a.CampaignDefaults, locked, normalizeAnswers(req.Answers))
	answers = forceAssignedHospitalAnswers(a, answers)
	answers = pruneAnswersToSchema(a.Schema, answers)
	if err := validateRequiredAnswers(a.Schema, answers); err != nil {
		return nil, err
	}
	openHospital := a.HospitalId == nil || (a.HospitalId != nil && *a.HospitalId <= 0)
	hid, err := l.resolveSubmissionHospitalID(a, req.HospitalId, answers)
	if err != nil {
		return nil, err
	}
	if openHospital {
		ansName := extractHospitalNameFromAnswers(a.Schema, answers)
		if ansName == "" && (hid == nil || *hid <= 0) {
			return nil, NewCodeError(400, "请填写医院名称")
		}
	}
	sub, err := l.svcCtx.SurveyModel.Submit(l.ctx, id, uid, answers, hid)
	if err != nil {
		if strings.Contains(err.Error(), "locked") {
			return nil, NewCodeError(409, "答卷已审核通过，无法再次提交")
		}
		l.Errorf("submit: %v", err)
		return nil, ErrInternal
	}

	resp := &types.SurveySubmissionResponse{Submission: toSurveySubmissionInfo(sub)}
	// collector_open: after each submit, open a fresh blank task so collector can fill again.
	if openHospital && a.CampaignStatus == "active" {
		camp, err := l.svcCtx.SurveyModel.FindCampaignById(l.ctx, a.CampaignId)
		if err != nil {
			l.Errorf("find campaign after submit: %v", err)
		} else if camp != nil && camp.DistributionMode == "collector_open" && camp.Status == "active" {
			nextID, err := l.svcCtx.SurveyModel.CreateOpenAssignment(l.ctx, a.CampaignId, a.AssigneeId)
			if err != nil {
				l.Errorf("spawn next open assignment: %v", err)
			} else {
				resp.NextAssignmentId = &nextID
			}
		}
	}
	return resp, nil
}

func (l *SurveyLogic) ListSubmissions(req *types.ListSurveySubmissionsRequest) (*types.ListSurveySubmissionsResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	page, size := req.Page, req.PageSize
	if page <= 0 {
		page = 1
	}
	if size <= 0 {
		size = 50
	}
	status := req.Status
	if status == "" {
		status = "submitted"
	}
	items, total, err := l.svcCtx.SurveyModel.ListSubmissions(l.ctx, model.SurveySubmissionFilter{
		Status: status, Limit: size, Offset: (page - 1) * size,
	})
	if err != nil {
		return nil, ErrInternal
	}
	out := make([]types.SurveySubmissionInfo, 0, len(items))
	for i := range items {
		out = append(out, toSurveySubmissionInfo(&items[i]))
	}
	return &types.ListSurveySubmissionsResponse{Total: total, Items: out}, nil
}

func (l *SurveyLogic) UpdateSubmissionAnswers(id int64, req *types.UpdateSurveySubmissionAnswersRequest) (*types.SurveySubmissionResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	sub, a, err := l.loadPendingSubmission(id)
	if err != nil {
		return nil, err
	}
	answers, err := l.prepareAdminReviewAnswers(a, req.Answers)
	if err != nil {
		return nil, err
	}
	if err := l.persistAdminReviewAnswers(id, a, sub, answers, req.HospitalId); err != nil {
		return nil, err
	}
	sub, err = l.svcCtx.SurveyModel.FindSubmissionById(l.ctx, id)
	if err != nil || sub == nil {
		return nil, ErrInternal
	}
	// Keep schema from the assignment so the review editor can re-render after save.
	sub.Schema = a.Schema
	return &types.SurveySubmissionResponse{Submission: toSurveySubmissionInfo(sub)}, nil
}

func (l *SurveyLogic) ApproveSubmission(id int64, req *types.ReviewSurveySubmissionRequest) (*types.SurveySubmissionResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}

	sub, a, err := l.loadPendingSubmission(id)
	if err != nil {
		return nil, err
	}

	// Optional answers: persist first, then publish/writeback against the updated map.
	// Approving with a nil/empty answers body keeps today's no-edit path.
	if req != nil && req.Answers != nil {
		answers, err := l.prepareAdminReviewAnswers(a, req.Answers)
		if err != nil {
			return nil, err
		}
		if err := l.persistAdminReviewAnswers(id, a, sub, answers, req.HospitalId); err != nil {
			return nil, err
		}
		sub.Answers = answers
		if hid, err := l.resolveSubmissionHospitalID(a, req.HospitalId, answers); err != nil {
			return nil, err
		} else if hid != nil && *hid > 0 {
			sub.HospitalId = hid
		}
	}

	previousHospitalID := sub.HospitalId
	if previousHospitalID == nil && a.HospitalId != nil && *a.HospitalId > 0 {
		previousHospitalID = a.HospitalId
	}

	outcome, err := l.publishSubmissionToHospital(uid, a, sub)
	if err != nil {
		return nil, err
	}
	hospitalID := outcome.HospitalID

	if err := l.svcCtx.SurveyModel.ReviewSubmission(l.ctx, id, uid, "approved", strings.TrimSpace(req.Note)); err != nil {
		if err == pgx.ErrNoRows {
			return nil, NewCodeError(409, "仅能审核已提交的答卷")
		}
		l.Errorf("review approve: %v", err)
		return nil, ErrInternal
	}
	if err := l.svcCtx.SurveyModel.SetSubmissionHospital(l.ctx, id, hospitalID); err != nil {
		l.Errorf("link hospital: %v", err)
		return nil, ErrInternal
	}

	// EQA writeback when answers contain eqa_year/eqa_scope or EQA field codes
	if err := NewEqaLogic(l.ctx, l.svcCtx).WritebackFromSurveyAnswers(uid, hospitalID, sub.Answers); err != nil {
		l.Errorf("eqa writeback: %v", err)
		return nil, ErrInternal
	}
	// Assay tree block → hospital_assays by leaf codes
	if err := NewAssayProjectLogic(l.ctx, l.svcCtx).WritebackFromSurveyAnswers(hospitalID, sub.Answers); err != nil {
		l.Errorf("assay writeback: %v", err)
		return nil, ErrInternal
	}
	if err := l.saveApprovalSnapshot(id, previousHospitalID, outcome); err != nil {
		l.Errorf("save approval snapshot: %v", err)
		return nil, ErrInternal
	}

	sub, err = l.svcCtx.SurveyModel.FindSubmissionById(l.ctx, id)
	if err != nil || sub == nil {
		return nil, ErrInternal
	}
	return &types.SurveySubmissionResponse{Submission: toSurveySubmissionInfo(sub)}, nil
}

func (l *SurveyLogic) RejectSubmission(id int64, req *types.ReviewSurveySubmissionRequest) (*types.SurveySubmissionResponse, error) {
	note := strings.TrimSpace(req.Note)
	if note == "" {
		return nil, NewCodeError(400, "驳回请填写原因")
	}
	return l.review(id, "rejected", note)
}

func (l *SurveyLogic) review(id int64, status, note string) (*types.SurveySubmissionResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	if err := l.svcCtx.SurveyModel.ReviewSubmission(l.ctx, id, uid, status, strings.TrimSpace(note)); err != nil {
		if err == pgx.ErrNoRows {
			return nil, NewCodeError(409, "仅能审核已提交的答卷")
		}
		l.Errorf("review: %v", err)
		return nil, ErrInternal
	}
	sub, err := l.svcCtx.SurveyModel.FindSubmissionById(l.ctx, id)
	if err != nil || sub == nil {
		return nil, ErrInternal
	}
	return &types.SurveySubmissionResponse{Submission: toSurveySubmissionInfo(sub)}, nil
}

func (l *SurveyLogic) publishSubmissionToHospital(reviewerID int64, a *model.SurveyAssignment, sub *model.SurveySubmission) (hospitalPublishOutcome, error) {
	plan, err := l.buildHospitalPublishPlan(a, sub)
	if err != nil {
		return hospitalPublishOutcome{}, err
	}

	var before *approvalHospitalState
	if plan.Existing != nil {
		before, err = l.captureHospitalPublishState(plan.Existing.Id)
		if err != nil {
			l.Errorf("capture hospital before-image: %v", err)
			return hospitalPublishOutcome{}, ErrInternal
		}
	}

	var hospitalID int64
	created := plan.Existing == nil
	if created {
		if err := l.rejectHospitalNameConflict(0, plan.After.Name, plan.After.Province, plan.After.City); err != nil {
			return hospitalPublishOutcome{}, err
		}
		h := plan.After
		h.CreatedBy = ptrInt64(reviewerID)
		h.UpdatedBy = ptrInt64(reviewerID)
		hospitalID, err = l.svcCtx.HospitalModel.Insert(l.ctx, &h)
		if err != nil {
			l.Errorf("insert hospital from survey: %v", err)
			if isUniqueViolation(err) {
				return hospitalPublishOutcome{}, hospitalNameConflictError(plan.After.Name, plan.After.Province, plan.After.City)
			}
			return hospitalPublishOutcome{}, NewCodeError(400, "写入医院失败，可能已存在同名医院或字段不合法")
		}
	} else {
		h := plan.After
		h.UpdatedBy = ptrInt64(reviewerID)
		if err := l.rejectHospitalNameConflict(h.Id, h.Name, h.Province, h.City); err != nil {
			return hospitalPublishOutcome{}, err
		}
		if err := l.svcCtx.HospitalModel.Update(l.ctx, &h); err != nil {
			l.Errorf("update hospital from survey: %v", err)
			if isUniqueViolation(err) {
				return hospitalPublishOutcome{}, hospitalNameConflictError(h.Name, h.Province, h.City)
			}
			return hospitalPublishOutcome{}, NewCodeError(400, "更新医院失败，请检查字段是否合法")
		}
		hospitalID = h.Id
	}

	if err := l.publishDevices(reviewerID, hospitalID, plan.DeviceRows); err != nil {
		return hospitalPublishOutcome{}, err
	}
	if err := l.dualWriteMasterData(hospitalID, plan.After.Archive, plan.Attributes, plan.Metrics); err != nil {
		l.Errorf("dual-write master data: %v", err)
		// non-fatal for approve: hospital/devices already saved
	}
	return hospitalPublishOutcome{HospitalID: hospitalID, Created: created, Before: before}, nil
}

func (l *SurveyLogic) dualWriteMasterData(hospitalID int64, archive map[string]any, attributes, metrics map[string]string) error {
	md := l.svcCtx.MasterDataModel
	if stage, ok := attributes["customer_stage"]; ok && !model.IsAllowedEnum(stage, model.CustomerStageEnum) {
		return NewCodeError(400, "客户所在阶段不在可选范围内："+stage)
	}
	if err := md.UpsertAttributes(l.ctx, hospitalID, attributes); err != nil {
		return err
	}
	year := model.CurrentMetricYear()
	if err := md.UpsertMetrics(l.ctx, hospitalID, year, metrics); err != nil {
		return err
	}
	// SyncAssaysFromArchive retired (hierarchical assay_block owns hospital_assays).
	if s := archiveString(archive, "reagentSupplier"); s != "" {
		if err := md.UpsertSupply(l.ctx, hospitalID, s, "reagent_vendor", "", "", ""); err != nil {
			return err
		}
	}
	if s := archiveString(archive, "supplyChannel"); s != "" {
		if err := md.UpsertSupply(l.ctx, hospitalID, s, "channel", "", "", ""); err != nil {
			return err
		}
	}
	for fieldKey, role := range model.KnownRoleKeys {
		name := archiveString(archive, fieldKey)
		emp := ""
		if empKey, ok := model.RoleEmployeeNoKeys[fieldKey]; ok {
			emp = archiveString(archive, empKey)
		}
		if name != "" || emp != "" {
			if err := md.UpsertRoleAssignment(l.ctx, hospitalID, role, name, emp); err != nil {
				return err
			}
		}
	}
	return nil
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func (l *SurveyLogic) publishDevices(reviewerID, hospitalID int64, rows []map[string]any) error {
	for _, row := range rows {
		modelName := anyToString(row["model"])
		serial := anyToString(row["serialNo"])
		if modelName == "" && serial == "" && anyToString(row["assayLineCode"]) == "" {
			continue
		}
		if modelName == "" {
			modelName = "未知机型"
		}
		brand := firstNonEmpty(anyToString(row["brand"]), anyToString(row["company"]), "迈瑞")
		line := strings.TrimSpace(anyToString(row["assayLineCode"]))
		if line == "" {
			line = strings.TrimSpace(anyToString(row["lineCode"]))
		}
		cat := strings.TrimSpace(anyToString(row["category"]))
		if cat == "" {
			cat = model.CategoryFromAssayLine(line)
		}
		if cat == "" {
			cat = "immuno"
		}
		itemCodes := anyToStringSlice(row["itemCodes"])
		if len(itemCodes) == 0 {
			itemCodes = anyToStringSlice(row["codes"])
		}
		serviceEval := firstNonEmpty(
			anyToString(row["serviceEvaluation"]),
			anyToString(row["service_evaluation"]),
			anyToString(row["客户服务评价"]),
		)
		if !model.IsAllowedEnum(serviceEval, model.DeviceServiceEvaluationEnum) {
			return NewCodeError(400, "设备「客户服务评价」不在可选范围内："+serviceEval)
		}

		usageLoc := firstNonEmpty(
			anyToString(row["usageLocation"]),
			anyToString(row["usage_location"]),
		)
		reagentBrand := firstNonEmpty(
			anyToString(row["reagentBrand"]),
			anyToString(row["reagent_brand"]),
			anyToString(row["试剂品牌"]),
		)
		monthlyVol := firstNonEmpty(
			anyToString(row["monthlySampleVolume"]),
			anyToString(row["monthly_sample_volume"]),
			anyToString(row["月样本量"]),
		)
		deptHead := firstNonEmpty(
			anyToString(row["deptHead"]),
			anyToString(row["dept_head"]),
			anyToString(row["科室负责人"]),
		)
		channelCsa := firstNonEmpty(
			anyToString(row["channelCsa"]),
			anyToString(row["channel_csa"]),
			anyToString(row["渠道CSA"]),
		)
		remarkParts := []string{}
		if vol := anyToString(row["mindraySampleVolume"]); vol != "" {
			remarkParts = append(remarkParts, "迈瑞标本量:"+vol)
		}
		if oa := anyToString(row["otherAnalyzers"]); oa != "" {
			remarkParts = append(remarkParts, "其它发光仪:"+oa)
		}
		if r := anyToString(row["remark"]); r != "" {
			remarkParts = append(remarkParts, r)
		}
		remark := strings.Join(remarkParts, "；")

		var installedAt *time.Time
		if raw := anyToString(row["installedAt"]); raw != "" {
			if t, err := parseFlexibleDate(raw); err == nil {
				installedAt = &t
			}
		}
		var enabledAt *time.Time
		if raw := firstNonEmpty(anyToString(row["enabledAt"]), anyToString(row["enabled_at"])); raw != "" {
			if t, err := parseFlexibleDate(raw); err == nil {
				enabledAt = &t
			}
		}

		existing, err := l.svcCtx.DeviceModel.FindByHospitalSerial(l.ctx, hospitalID, serial)
		if err != nil {
			l.Errorf("find device: %v", err)
			return ErrInternal
		}
		if existing == nil {
			_, err = l.svcCtx.DeviceModel.Insert(l.ctx, &model.Device{
				HospitalId: hospitalID, Brand: brand, Category: cat, AssayLineCode: line,
				Model: modelName, SerialNo: serial,
				Status: "active", InstalledAt: installedAt, EnabledAt: enabledAt,
				UsageLocation: usageLoc, Remark: remark,
				ServiceEvaluation: serviceEval,
				ReagentBrand:      reagentBrand, MonthlySampleVolume: monthlyVol,
				DeptHead: deptHead, ChannelCsa: channelCsa,
				ItemCodes: itemCodes,
				CreatedBy: ptrInt64(reviewerID), UpdatedBy: ptrInt64(reviewerID),
			})
			if err != nil {
				l.Errorf("insert device: %v", err)
				return NewCodeError(400, "写入设备失败："+modelName)
			}
			continue
		}
		existing.Brand = brand
		existing.Category = cat
		if line != "" {
			existing.AssayLineCode = line
		}
		existing.Model = modelName
		existing.ItemCodes = itemCodes
		if serviceEval != "" {
			existing.ServiceEvaluation = serviceEval
		}
		if installedAt != nil {
			existing.InstalledAt = installedAt
		}
		if enabledAt != nil {
			existing.EnabledAt = enabledAt
		}
		if usageLoc != "" {
			existing.UsageLocation = usageLoc
		}
		if reagentBrand != "" {
			existing.ReagentBrand = reagentBrand
		}
		if monthlyVol != "" {
			existing.MonthlySampleVolume = monthlyVol
		}
		if deptHead != "" {
			existing.DeptHead = deptHead
		}
		if channelCsa != "" {
			existing.ChannelCsa = channelCsa
		}
		if remark != "" {
			existing.Remark = remark
		}
		existing.Status = "active"
		existing.UpdatedBy = ptrInt64(reviewerID)
		if err := l.svcCtx.DeviceModel.Update(l.ctx, existing); err != nil {
			l.Errorf("update device: %v", err)
			return NewCodeError(400, "更新设备失败："+modelName)
		}
	}
	if err := l.svcCtx.DeviceModel.SyncHospitalAssaysFromDevices(l.ctx, hospitalID); err != nil {
		l.Errorf("sync assays from devices: %v", err)
		return NewCodeError(400, "同步设备检测项目失败")
	}
	return nil
}

// extractAllDeviceRows collects device rows from legacy key "devices" and any device_block answer.
func extractAllDeviceRows(answers map[string]any) []map[string]any {
	if answers == nil {
		return nil
	}
	out := extractDeviceAnswers(answers["devices"])
	for k, v := range answers {
		if k == "devices" {
			continue
		}
		m, ok := v.(map[string]any)
		if !ok {
			continue
		}
		if _, has := m["devices"]; has {
			out = append(out, extractDeviceAnswers(m)...)
		}
	}
	return out
}

type surveySchemaField struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Required bool   `json:"required"`
	Target   string `json:"target"`
	Type     string `json:"type"`
}

func (l *SurveyLogic) ensureAssignee(assignmentID, uid int64) (*model.SurveyAssignment, error) {
	a, err := l.svcCtx.SurveyModel.FindAssignmentById(l.ctx, assignmentID)
	if err != nil {
		return nil, ErrInternal
	}
	if a == nil {
		return nil, NewCodeError(404, "任务不存在")
	}
	if a.AssigneeId != uid {
		return nil, ErrForbidden
	}
	return a, nil
}

func toSurveyTemplateInfo(t *model.SurveyTemplate) types.SurveyTemplateInfo {
	schema := t.Schema
	if len(schema) == 0 {
		schema = json.RawMessage(`{"fields":[]}`)
	}
	return types.SurveyTemplateInfo{
		Id: t.Id, Code: t.Code, Title: t.Title, Description: t.Description,
		Schema: schema, Version: t.Version, Status: t.Status,
	}
}

func toSurveyCampaignInfo(c *model.SurveyCampaign, assigns []types.SurveyAssignmentBrief) types.SurveyCampaignInfo {
	mode := c.DistributionMode
	if mode == "" {
		mode = "hospital"
	}
	info := types.SurveyCampaignInfo{
		Id: c.Id, TemplateId: c.TemplateId, TemplateCode: c.TemplateCode, TemplateTitle: c.TemplateTitle,
		Title: c.Title, Description: c.Description, Status: c.Status,
		Defaults: c.Defaults, LockedKeys: c.LockedKeys, DistributionMode: mode,
		AssignmentCount: c.AssignmentCount, ApprovedCount: c.ApprovedCount,
		PendingReviewCount: c.PendingReviewCount, RejectedCount: c.RejectedCount,
		OpenSlotCount: c.OpenSlotCount, ProgressStatus: campaignProgressStatus(c),
		CreatedAt:     formatTime(c.CreatedAt),
		AssigneeNames: c.AssigneeNames, Assignments: assigns,
	}
	if c.DueAt != nil {
		info.DueAt = formatTime(*c.DueAt)
	}
	return info
}

// campaignProgressStatus derives the badge shown on the campaign list.
// collector_open always spawns a leftover empty todo after each submit, so the
// raw campaign.status stays "active" even when every real submission is done.
func campaignProgressStatus(c *model.SurveyCampaign) string {
	switch c.Status {
	case "closed":
		return "closed"
	case "draft":
		return "draft"
	}
	if c.PendingReviewCount > 0 {
		return "pending_review"
	}
	unfinished := c.AssignmentCount - c.ApprovedCount - c.RejectedCount - c.PendingReviewCount - c.OpenSlotCount
	if unfinished < 0 {
		unfinished = 0
	}
	if unfinished == 0 && c.ApprovedCount > 0 {
		return "approved"
	}
	if unfinished == 0 && c.RejectedCount > 0 {
		return "rejected"
	}
	return "active"
}

func toSurveyAssignmentInfo(a *model.SurveyAssignment, answers map[string]any, note string) types.SurveyAssignmentInfo {
	schema := a.Schema
	if len(schema) == 0 {
		schema = json.RawMessage(`{"fields":[]}`)
	}
	hospitalOpen := a.HospitalId == nil || (a.HospitalId != nil && *a.HospitalId <= 0)
	info := types.SurveyAssignmentInfo{
		Id: a.Id, CampaignId: a.CampaignId, CampaignTitle: a.CampaignTitle, CampaignStatus: a.CampaignStatus,
		Status: a.Status, HospitalId: a.HospitalId, HospitalName: a.HospitalName, HospitalOpen: hospitalOpen,
		TemplateId: a.TemplateId, TemplateCode: a.TemplateCode, TemplateTitle: a.TemplateTitle,
		Schema: schema, SubmissionId: a.SubmissionId, SubmissionStatus: a.SubmissionStatus,
		Answers: answers, ReviewNote: note,
	}
	if a.DueAt != nil {
		info.DueAt = formatTime(*a.DueAt)
	}
	return info
}

func toSurveySubmissionInfo(s *model.SurveySubmission) types.SurveySubmissionInfo {
	hospitalName := strings.TrimSpace(s.HospitalName)
	if hospitalName == "" {
		hospitalName = extractHospitalNameFromAnswers(s.Schema, s.Answers)
	}
	info := types.SurveySubmissionInfo{
		Id: s.Id, AssignmentId: s.AssignmentId, CampaignTitle: s.CampaignTitle,
		AssigneeName: s.AssigneeName, AssigneeEmail: s.AssigneeEmail, CollectorName: s.CollectorName,
		HospitalId: s.HospitalId, HospitalName: hospitalName, Answers: s.Answers, Schema: s.Schema,
		Status: s.Status, ReviewNote: s.ReviewNote,
	}
	if s.SubmittedAt != nil {
		info.SubmittedAt = formatTime(*s.SubmittedAt)
	}
	if s.ReviewedAt != nil {
		info.ReviewedAt = formatTime(*s.ReviewedAt)
	}
	if info.Answers == nil {
		info.Answers = map[string]any{}
	}
	return info
}

func normalizeStringMap(in map[string]string) map[string]string {
	out := map[string]string{}
	for k, v := range in {
		k = strings.TrimSpace(k)
		if k == "" {
			continue
		}
		out[k] = strings.TrimSpace(v)
	}
	return out
}

func normalizeAnswers(in map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range in {
		k = strings.TrimSpace(k)
		if k == "" {
			continue
		}
		switch t := v.(type) {
		case string:
			out[k] = strings.TrimSpace(t)
		default:
			out[k] = v
		}
	}
	return out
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

var defaultDeviceSubFieldRequired = []string{"model", "serialNo", "installedAt", "enabledAt"}

var deviceSubFieldLabelMap = map[string]string{
	"brand":               "所属公司",
	"model":               "机型",
	"serialNo":            "序列号",
	"installedAt":         "安装日期",
	"enabledAt":           "到期时间",
	"usageLocation":       "使用位置",
	"assayLineCode":       "所属检测线",
	"itemCodes":           "检测细项覆盖",
	"reagentBrand":        "试剂品牌",
	"monthlySampleVolume": "月样本量",
	"deptHead":            "科室负责人",
	"channelCsa":          "渠道CSA",
	"serviceEvaluation":   "客户服务评价",
}

func deviceBlockRequiredKeys(configured []string, explicit bool) []string {
	if !explicit {
		return append([]string{}, defaultDeviceSubFieldRequired...)
	}
	allowed := map[string]struct{}{}
	for k := range deviceSubFieldLabelMap {
		allowed[k] = struct{}{}
	}
	seen := map[string]struct{}{}
	out := make([]string, 0, len(configured))
	for _, raw := range configured {
		k := strings.TrimSpace(raw)
		k = strings.TrimPrefix(k, "devices[].")
		if k == "" {
			continue
		}
		if _, ok := allowed[k]; !ok {
			continue
		}
		if _, dup := seen[k]; dup {
			continue
		}
		seen[k] = struct{}{}
		out = append(out, k)
	}
	return out
}

func devicePropLabel(key string) string {
	if v, ok := deviceSubFieldLabelMap[key]; ok {
		return v
	}
	return key
}

func devicePropFilled(row map[string]any, key string) bool {
	if row == nil {
		return false
	}
	v, ok := row[key]
	if !ok || v == nil {
		return false
	}
	if key == "itemCodes" {
		switch t := v.(type) {
		case []any:
			return len(t) > 0
		case []string:
			return len(t) > 0
		default:
			return anyToString(v) != ""
		}
	}
	return anyToString(v) != ""
}

func isHospitalNameSchemaField(f schemaFieldMeta) bool {
	t := strings.TrimSpace(f.Target)
	if t == "hospital.name" || t == "hospital.archive.customerName" {
		return true
	}
	if strings.EqualFold(strings.TrimSpace(f.OptionsSource), "hospitals") {
		return true
	}
	k := strings.ToLower(strings.TrimSpace(f.Key))
	if k == "name" || k == "hospitalname" || k == "customername" {
		return true
	}
	label := f.Label
	return strings.Contains(label, "客户名称") || strings.Contains(label, "医院名称")
}

func hospitalNameFieldKeys(schemaJSON json.RawMessage) []string {
	out := make([]string, 0)
	for _, f := range parseSchemaFields(schemaJSON) {
		if strings.TrimSpace(f.Key) == "" || strings.EqualFold(strings.TrimSpace(f.Type), "repeat") {
			continue
		}
		if isHospitalNameSchemaField(f) {
			out = append(out, f.Key)
		}
	}
	return uniqueStrings(out)
}

func assignmentEffectiveLockedKeys(a *model.SurveyAssignment) []string {
	locked := effectiveLockedKeys(a.Schema, a.LockedKeys)
	if a != nil && a.HospitalId != nil && *a.HospitalId > 0 {
		locked = uniqueStrings(append(locked, hospitalNameFieldKeys(a.Schema)...))
	}
	return locked
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func hospitalNamesEqual(a, b string) bool {
	return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b))
}

func hospitalNameConflictError(name, province, city string) error {
	loc := strings.TrimSpace(strings.Join([]string{strings.TrimSpace(province), strings.TrimSpace(city)}, " "))
	if loc != "" {
		return NewCodeError(409, "已存在同名客户「"+name+"」（"+loc+"），无法创建或更新为此名称")
	}
	return NewCodeError(409, "已存在同名客户「"+name+"」，无法创建或更新为此名称")
}

// rejectHospitalNameConflict reports a unique (name, province, city) clash with
// another hospital. hospitalID 0 means a create (any match is a conflict).
func (l *SurveyLogic) rejectHospitalNameConflict(hospitalID int64, name, province, city string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil
	}
	other, err := l.svcCtx.HospitalModel.FindByNameProvinceCity(l.ctx, name, province, city)
	if err != nil {
		l.Errorf("check hospital name conflict: %v", err)
		return ErrInternal
	}
	if other != nil && other.Id != hospitalID {
		return hospitalNameConflictError(name, province, city)
	}
	return nil
}

func forceAssignedHospitalAnswers(a *model.SurveyAssignment, answers map[string]any) map[string]any {
	if a == nil || a.HospitalId == nil || *a.HospitalId <= 0 {
		return answers
	}
	name := strings.TrimSpace(a.HospitalName)
	if name == "" {
		return answers
	}
	out := map[string]any{}
	for k, v := range answers {
		out[k] = v
	}
	for _, k := range hospitalNameFieldKeys(a.Schema) {
		out[k] = name
	}
	return out
}

// mapHospitalToSchemaAnswers maps hospital columns, archive keys, attributes, and
// metrics onto template field keys. attrs/metrics may be nil when none are stored.
// Empty values are omitted; hospital grade (hospital.level) is never copied into
// customer level (hospital.attributes.customer_level).
func mapHospitalToSchemaAnswers(schemaJSON json.RawMessage, h *model.Hospital, attrs map[string]string, metrics map[string]string) map[string]any {
	if h == nil {
		return map[string]any{}
	}
	raw := hospitalPrefillAnswers(h)
	out := map[string]any{}
	for _, f := range parseSchemaFields(schemaJSON) {
		key := strings.TrimSpace(f.Key)
		if key == "" || strings.EqualFold(strings.TrimSpace(f.Type), "repeat") {
			continue
		}
		val := lookupHospitalPrefillValue(f, h, raw, attrs, metrics)
		if isHospitalNameSchemaField(f) && anyToString(val) == "" {
			val = h.Name
		}
		if s := anyToString(val); s != "" {
			out[key] = val
		}
	}
	if schemaHasDevicesRepeat(schemaJSON) {
		if _, ok := out["devices"]; !ok {
			out["devices"] = []any{}
		}
	}
	return out
}

func hospitalPrefillAnswers(h *model.Hospital) map[string]any {
	out := map[string]any{}
	set := func(k, v string) {
		k = strings.TrimSpace(k)
		v = strings.TrimSpace(v)
		if k == "" || v == "" {
			return
		}
		if cur, ok := out[k]; ok && anyToString(cur) != "" {
			return
		}
		out[k] = v
	}
	set("name", h.Name)
	set("province", h.Province)
	set("city", h.City)
	set("district", h.District)
	set("level", h.Level)
	set("type", h.Type)
	set("status", h.Status)
	set("address", h.Address)
	set("remark", h.Remark)
	set("customerCode", h.CustomerCode)
	set("customer_code", h.CustomerCode)
	set("region", h.Region)
	set("branchOffice", h.BranchOffice)
	set("branch_office", h.BranchOffice)

	reserved := map[string]struct{}{
		"name": {}, "province": {}, "city": {}, "district": {}, "level": {}, "type": {},
		"status": {}, "address": {}, "remark": {}, "customerCode": {}, "customer_code": {},
		"region": {}, "branchOffice": {}, "branch_office": {},
	}
	for k, v := range h.Archive {
		s := formatPrefillValue(v)
		if s == "" {
			continue
		}
		if _, taken := reserved[k]; taken {
			continue
		}
		set(k, s)
		if alt := camelToSnakeKey(k); alt != k {
			if _, taken := reserved[alt]; !taken {
				set(alt, s)
			}
		}
		if alt := snakeToCamelKey(k); alt != k {
			if _, taken := reserved[alt]; !taken {
				set(alt, s)
			}
		}
	}
	return out
}

func lookupHospitalPrefillValue(f schemaFieldMeta, h *model.Hospital, raw map[string]any, attrs, metrics map[string]string) any {
	target := strings.TrimSpace(f.Target)
	key := strings.TrimSpace(f.Key)
	switch {
	case target == "hospital.name" || target == "hospital.archive.customerName":
		if v := strings.TrimSpace(h.Name); v != "" {
			return v
		}
		return rawLookup(raw, "customerName")
	case strings.HasPrefix(target, "hospital.attributes."):
		attrKey := strings.TrimPrefix(target, "hospital.attributes.")
		if v := attrPrefillValue(attrs, attrKey); v != "" {
			return v
		}
		return archiveAliasForAttr(h.Archive, attrKey)
	case strings.HasPrefix(target, "hospital.metrics."):
		return strings.TrimSpace(metrics[strings.TrimPrefix(target, "hospital.metrics.")])
	case strings.HasPrefix(target, "hospital.archive."):
		ak := strings.TrimPrefix(target, "hospital.archive.")
		if v := archiveLookup(h.Archive, ak); v != "" {
			return v
		}
		if attrKey, ok := model.KnownAttributeKeys[ak]; ok {
			if v := attrPrefillValue(attrs, attrKey); v != "" {
				return v
			}
		}
		if code := metricCodeForKey(ak); code != "" {
			return strings.TrimSpace(metrics[code])
		}
		return nil
	case strings.HasPrefix(target, "hospital."):
		col := strings.TrimPrefix(target, "hospital.")
		if v := rawLookup(raw, col); v != "" {
			return v
		}
		return archiveLookup(h.Archive, col)
	default:
		return fallbackPrefillByKey(key, f.Label, raw, h.Archive, attrs, metrics)
	}
}

func fallbackPrefillByKey(key, label string, raw map[string]any, archive map[string]any, attrs, metrics map[string]string) any {
	if v := rawLookup(raw, key); v != "" {
		return v
	}
	if attrKey, ok := model.KnownAttributeKeys[key]; ok {
		if v := attrPrefillValue(attrs, attrKey); v != "" {
			return v
		}
		if v := archiveAliasForAttr(archive, attrKey); v != "" {
			return v
		}
	}
	if code := metricCodeForKey(key); code != "" {
		if v := strings.TrimSpace(metrics[code]); v != "" {
			return v
		}
	}
	if v := archiveLookup(archive, key); v != "" {
		return v
	}
	if attrKey, ok := prefillLabelAttrKeys[strings.TrimSpace(label)]; ok {
		if v := attrPrefillValue(attrs, attrKey); v != "" {
			return v
		}
		if v := archiveAliasForAttr(archive, attrKey); v != "" {
			return v
		}
	}
	return nil
}

// prefillLabelAttrKeys maps exact questionnaire labels to attribute keys when
// the field has no usable target. "医院等级" is intentionally omitted because it
// may mean hospital grade or (in some templates) customer level.
var prefillLabelAttrKeys = map[string]string{
	"客户等级":        "customer_level",
	"客户所在阶段":      "customer_stage",
	"客户端待解决问题及需求": "pending_issues",
	"采集者姓名":       "collector_name",
}

func preferredMetrics(all []model.HospitalMetric, currentYear int) map[string]string {
	type rec struct {
		year  int
		value string
	}
	best := map[string]rec{}
	for _, m := range all {
		code := strings.TrimSpace(m.Code)
		val := strings.TrimSpace(m.Value)
		if code == "" || val == "" {
			continue
		}
		prev, ok := best[code]
		if !ok {
			best[code] = rec{year: m.Year, value: val}
			continue
		}
		if m.Year == currentYear && prev.year != currentYear {
			best[code] = rec{year: m.Year, value: val}
			continue
		}
		if prev.year != currentYear && m.Year > prev.year {
			best[code] = rec{year: m.Year, value: val}
		}
	}
	out := map[string]string{}
	for code, r := range best {
		out[code] = r.value
	}
	return out
}

func attrPrefillValue(attrs map[string]string, key string) string {
	if len(attrs) == 0 {
		return ""
	}
	for _, k := range []string{key, camelToSnakeKey(key), snakeToCamelKey(key)} {
		if v := strings.TrimSpace(attrs[k]); v != "" {
			return v
		}
	}
	if alt, ok := model.KnownAttributeKeys[key]; ok {
		if v := strings.TrimSpace(attrs[alt]); v != "" {
			return v
		}
	}
	return ""
}

func archiveAliasForAttr(archive map[string]any, attrKey string) string {
	if v := archiveLookup(archive, attrKey); v != "" {
		return v
	}
	for alias, code := range model.KnownAttributeKeys {
		if code == attrKey {
			if v := archiveLookup(archive, alias); v != "" {
				return v
			}
		}
	}
	return ""
}

func metricCodeForKey(key string) string {
	key = strings.TrimSpace(key)
	if key == "" {
		return ""
	}
	if code, ok := model.KnownMetricKeys[key]; ok {
		return code
	}
	if code, ok := model.KnownMetricKeys[snakeToCamelKey(key)]; ok {
		return code
	}
	if code, ok := model.KnownMetricKeys[camelToSnakeKey(key)]; ok {
		return code
	}
	for _, code := range model.KnownMetricKeys {
		if code == key || code == camelToSnakeKey(key) || code == snakeToCamelKey(key) {
			return code
		}
	}
	return ""
}

func rawLookup(raw map[string]any, key string) string {
	if raw == nil {
		return ""
	}
	for _, k := range []string{key, camelToSnakeKey(key), snakeToCamelKey(key)} {
		if v := anyToString(raw[k]); v != "" {
			return v
		}
	}
	return ""
}

func archiveLookup(archive map[string]any, key string) string {
	if archive == nil {
		return ""
	}
	for _, k := range []string{key, camelToSnakeKey(key), snakeToCamelKey(key)} {
		if v := formatPrefillValue(archive[k]); v != "" {
			return v
		}
	}
	return ""
}

func formatPrefillValue(v any) string {
	if v == nil {
		return ""
	}
	switch t := v.(type) {
	case string:
		return strings.TrimSpace(t)
	case []string:
		parts := make([]string, 0, len(t))
		for _, s := range t {
			s = strings.TrimSpace(s)
			if s != "" {
				parts = append(parts, s)
			}
		}
		return strings.Join(parts, "、")
	case []any:
		parts := make([]string, 0, len(t))
		for _, item := range t {
			switch item.(type) {
			case map[string]any:
				return ""
			}
			s := anyToString(item)
			if s != "" {
				parts = append(parts, s)
			}
		}
		return strings.Join(parts, "、")
	case map[string]any:
		return ""
	default:
		return anyToString(v)
	}
}

func camelToSnakeKey(s string) string {
	var b strings.Builder
	for i, r := range s {
		if r >= 'A' && r <= 'Z' {
			if i > 0 {
				b.WriteByte('_')
			}
			b.WriteRune(r - 'A' + 'a')
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

func snakeToCamelKey(s string) string {
	var b strings.Builder
	up := false
	for _, r := range s {
		if r == '_' {
			up = true
			continue
		}
		if up {
			if r >= 'a' && r <= 'z' {
				b.WriteRune(r - 'a' + 'A')
			} else {
				b.WriteRune(r)
			}
			up = false
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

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

func extractDeviceAnswers(raw any) []map[string]any {
	out := []map[string]any{}
	if raw == nil {
		return out
	}
	// device_block answer shape: { devices: [ {...}, ... ] }
	if m, ok := raw.(map[string]any); ok {
		if inner, has := m["devices"]; has {
			return extractDeviceAnswers(inner)
		}
		// single device row object
		if _, hasModel := m["model"]; hasModel {
			return []map[string]any{m}
		}
		return out
	}
	switch t := raw.(type) {
	case []any:
		for _, item := range t {
			if m, ok := item.(map[string]any); ok {
				out = append(out, m)
			}
		}
	case []map[string]any:
		return t
	}
	return out
}

func answerString(answers map[string]any, key string) string {
	if answers == nil {
		return ""
	}
	return anyToString(answers[key])
}

func anyToString(v any) string {
	if v == nil {
		return ""
	}
	switch t := v.(type) {
	case string:
		return strings.TrimSpace(t)
	case float64:
		return strings.TrimSpace(fmt.Sprintf("%v", t))
	case json.Number:
		return strings.TrimSpace(t.String())
	case bool:
		if t {
			return "true"
		}
		return "false"
	default:
		s := strings.TrimSpace(fmt.Sprint(t))
		if s == "<nil>" {
			return ""
		}
		return s
	}
}

func uniquePreserve(in []string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(in))
	for _, v := range in {
		v = strings.TrimSpace(v)
		if v == "" {
			continue
		}
		if _, ok := seen[v]; ok {
			continue
		}
		seen[v] = struct{}{}
		out = append(out, v)
	}
	return out
}

func parseFlexibleDate(raw string) (time.Time, error) {
	raw = strings.TrimSpace(raw)
	layouts := []string{"2006-01-02", "2006/01/02", time.RFC3339, "2006-01-02T15:04:05"}
	var last error
	for _, layout := range layouts {
		t, err := time.ParseInLocation(layout, raw, time.Local)
		if err == nil {
			return t, nil
		}
		last = err
	}
	return time.Time{}, last
}

func archiveString(archive map[string]any, key string) string {
	if archive == nil {
		return ""
	}
	v, ok := archive[key]
	if !ok || v == nil {
		return ""
	}
	return anyToString(v)
}

func uniqueInt64(ids []int64) []int64 {
	seen := map[int64]struct{}{}
	out := make([]int64, 0, len(ids))
	for _, id := range ids {
		if id <= 0 {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		out = append(out, id)
	}
	return out
}

func uniqueStrings(vals []string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(vals))
	for _, v := range vals {
		v = strings.TrimSpace(v)
		if v == "" {
			continue
		}
		if _, ok := seen[v]; ok {
			continue
		}
		seen[v] = struct{}{}
		out = append(out, v)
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

// parseDueAt accepts RFC3339 or HTML datetime-local (YYYY-MM-DDTHH:MM[:SS]).
func parseDueAt(raw string) (time.Time, error) {
	layouts := []string{
		time.RFC3339,
		time.RFC3339Nano,
		"2006-01-02T15:04:05Z07:00",
		"2006-01-02T15:04:05",
		"2006-01-02T15:04",
		"2006-01-02 15:04:05",
		"2006-01-02 15:04",
	}
	var lastErr error
	for _, layout := range layouts {
		t, err := time.ParseInLocation(layout, raw, time.Local)
		if err == nil {
			return t, nil
		}
		lastErr = err
	}
	return time.Time{}, lastErr
}

// go-zero httpx cannot bind JSON objects into json.RawMessage; requests use map[string]any.
func marshalSchemaMap(schema map[string]any) ([]byte, error) {
	if schema == nil {
		return nil, nil
	}
	return json.Marshal(schema)
}

func (l *SurveyLogic) loadPendingSubmission(id int64) (*model.SurveySubmission, *model.SurveyAssignment, error) {
	sub, err := l.svcCtx.SurveyModel.FindSubmissionById(l.ctx, id)
	if err != nil {
		return nil, nil, ErrInternal
	}
	if sub == nil {
		return nil, nil, NewCodeError(404, "答卷不存在")
	}
	if sub.Status != "submitted" {
		return nil, nil, NewCodeError(409, "仅能审核已提交的答卷")
	}
	a, err := l.svcCtx.SurveyModel.FindAssignmentById(l.ctx, sub.AssignmentId)
	if err != nil || a == nil {
		return nil, nil, ErrInternal
	}
	return sub, a, nil
}

// prepareAdminReviewAnswers normalizes admin edits. Locked campaign defaults are
// NOT re-applied — the admin is correcting them. The typed 客户/医院名称 is kept
// as-is; a new hospital is created on 通过 only if the name differs from the
// bound hospital (save-without-approve does not create one).
func (l *SurveyLogic) prepareAdminReviewAnswers(a *model.SurveyAssignment, raw map[string]any) (map[string]any, error) {
	answers := normalizeAnswers(raw)
	answers = pruneAnswersToSchema(a.Schema, answers)
	if err := validateRequiredAnswers(a.Schema, answers); err != nil {
		return nil, err
	}
	ansName := extractHospitalNameFromAnswers(a.Schema, answers)
	openHospital := a.HospitalId == nil || *a.HospitalId <= 0
	if openHospital {
		hid, err := l.resolveSubmissionHospitalID(a, nil, answers)
		if err != nil {
			return nil, err
		}
		if ansName == "" && (hid == nil || *hid <= 0) {
			return nil, NewCodeError(400, "请填写医院名称")
		}
	} else if ansName == "" {
		return nil, NewCodeError(400, "请填写医院名称")
	}
	return answers, nil
}

func (l *SurveyLogic) persistAdminReviewAnswers(id int64, a *model.SurveyAssignment, sub *model.SurveySubmission, answers map[string]any, reqHospitalID *int64) error {
	if err := l.svcCtx.SurveyModel.UpdateSubmittedAnswers(l.ctx, id, answers); err != nil {
		if err == pgx.ErrNoRows {
			return NewCodeError(409, "仅能审核已提交的答卷")
		}
		l.Errorf("update submission answers: %v", err)
		return ErrInternal
	}
	hid, err := l.resolveSubmissionHospitalID(a, reqHospitalID, answers)
	if err != nil {
		return err
	}
	if hid != nil && *hid > 0 {
		if err := l.svcCtx.SurveyModel.SetSubmissionHospital(l.ctx, id, *hid); err != nil {
			l.Errorf("link hospital after admin edit: %v", err)
			return ErrInternal
		}
		sub.HospitalId = hid
	}
	sub.Answers = answers
	return nil
}

func (l *SurveyLogic) resolveSubmissionHospitalID(a *model.SurveyAssignment, reqHospitalID *int64, answers map[string]any) (*int64, error) {
	if a != nil && a.HospitalId != nil && *a.HospitalId > 0 {
		return a.HospitalId, nil
	}
	ansName := extractHospitalNameFromAnswers(a.Schema, answers)
	if reqHospitalID != nil && *reqHospitalID > 0 {
		h, err := l.svcCtx.HospitalModel.FindById(l.ctx, *reqHospitalID)
		if err != nil {
			return nil, ErrInternal
		}
		if h != nil && (ansName == "" || strings.EqualFold(strings.TrimSpace(h.Name), ansName)) {
			id := h.Id
			return &id, nil
		}
	}
	if ansName != "" {
		h, err := l.svcCtx.HospitalModel.FindByName(l.ctx, ansName)
		if err != nil {
			return nil, ErrInternal
		}
		if h != nil {
			id := h.Id
			return &id, nil
		}
	}
	return nil, nil
}

func extractHospitalNameFromAnswers(schemaJSON json.RawMessage, answers map[string]any) string {
	if len(answers) == 0 {
		return ""
	}
	for _, k := range hospitalNameFieldKeys(schemaJSON) {
		if s := answerString(answers, k); s != "" {
			return s
		}
	}
	for _, k := range []string{"name", "hospitalName", "hospital_name", "customerName", "customer_name"} {
		if s := answerString(answers, k); s != "" {
			return s
		}
	}
	return ""
}

func cityFromBranchOrDefault(branchOffice, province string) string {
	b := strings.TrimSpace(branchOffice)
	b = strings.TrimSuffix(b, "分公司")
	b = strings.TrimSpace(b)
	if b != "" {
		if strings.HasSuffix(b, "市") || strings.HasSuffix(b, "地区") || strings.HasSuffix(b, "州") || strings.HasSuffix(b, "县") {
			return b
		}
		return b + "市"
	}
	if strings.TrimSpace(province) == "" || strings.TrimSpace(province) == defaultDashboardProvince {
		return "合肥市"
	}
	return strings.TrimSpace(province)
}

func isAllowedHospitalLevel(level string) bool {
	switch strings.TrimSpace(level) {
	case "三级甲等", "三级乙等", "二级甲等", "二级乙等", "一级":
		return true
	default:
		return false
	}
}

func isAllowedHospitalType(typ string) bool {
	switch strings.TrimSpace(typ) {
	case "综合医院", "专科医院", "中医医院", "妇幼保健院":
		return true
	default:
		return false
	}
}

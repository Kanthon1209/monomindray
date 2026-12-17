package logic

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"

	"github.com/jackc/pgx/v5"
)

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
		nameKeys := hospitalNameFieldKeys(tpl.Schema)
		if !slices.ContainsFunc(nameKeys, func(key string) bool { return !slices.Contains(c.LockedKeys, key) }) {
			return nil, NewCodeError(400, "模板没有可填写的医院名称，请改用指定医院或更换模板")
		}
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

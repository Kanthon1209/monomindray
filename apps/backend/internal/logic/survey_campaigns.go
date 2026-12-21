package logic

import (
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
	if mode != "hospital" && !model.IsCollectorChoice(mode) {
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

	if model.IsCollectorChoice(mode) {
		ids := uniqueInt64(append(req.AssigneeIds, req.AssigneeId))
		if len(ids) != 1 || len(req.Allocations) > 0 || len(req.HospitalIds) > 0 {
			return nil, NewCodeError(400, "自由采集请选择一名采集员")
		}
		if err := l.validateCollector(ids[0]); err != nil {
			return nil, err
		}
		nameKeys := hospitalNameFieldKeys(tpl.Schema)
		if !slices.ContainsFunc(nameKeys, func(key string) bool { return !slices.Contains(c.LockedKeys, key) }) {
			return nil, NewCodeError(400, "模板没有可填写的医院名称，请改用专项采集或更换模板")
		}
		c.MemberIDs = ids
		specs = []model.SurveyAssignmentSpec{{AssigneeID: ids[0]}}
	} else {
		allocations := req.Allocations
		if len(allocations) == 0 {
			// Existing clients send a single collector and a list of hospitals.
			ids := uniqueInt64(append(req.AssigneeIds, req.AssigneeId))
			if len(ids) != 1 {
				return nil, NewCodeError(400, "请选择采集员")
			}
			allocations = []types.SurveyCampaignAllocation{{AssigneeId: ids[0], HospitalIds: req.HospitalIds}}
		} else if req.AssigneeId != 0 || len(req.HospitalIds) > 0 || len(req.AssigneeIds) > 0 {
			return nil, NewCodeError(400, "请按采集员分别分配客户")
		}
		c.LockedKeys = uniqueStrings(append(c.LockedKeys, hospitalNameFieldKeys(tpl.Schema)...))
		c.MemberIDs, specs, err = l.prepareAllocations(tpl, allocations)
		if err != nil {
			return nil, err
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
	ids := make([]int64, len(items))
	for i := range items {
		ids[i] = items[i].Id
	}
	briefs, err := l.campaignAssignments(ids)
	if err != nil {
		return nil, err
	}
	out := make([]types.SurveyCampaignInfo, 0, len(items))
	for i := range items {
		out = append(out, toSurveyCampaignInfo(&items[i], briefs[items[i].Id]))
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
	briefs, err := l.campaignAssignments([]int64{id})
	if err != nil {
		return nil, err
	}
	return &types.SurveyCampaignResponse{Campaign: toSurveyCampaignInfo(c, briefs[id])}, nil
}

func (l *SurveyLogic) campaignAssignments(ids []int64) (map[int64][]types.SurveyAssignmentBrief, error) {
	briefs := make(map[int64][]types.SurveyAssignmentBrief)
	if len(ids) == 0 {
		return briefs, nil
	}
	assigns, err := l.svcCtx.SurveyModel.ListAssignmentsByCampaigns(l.ctx, ids)
	if err != nil {
		return nil, ErrInternal
	}
	for i := range assigns {
		id := assigns[i].CampaignId
		if assigns[i].HospitalName == "" && len(assigns[i].ListAnswers) > 0 {
			assigns[i].HospitalName = extractHospitalNameFromAnswers(assigns[i].Schema, assigns[i].ListAnswers)
		}
		briefs[id] = append(briefs[id], types.SurveyAssignmentBrief{
			Id: assigns[i].Id, AssigneeId: assigns[i].AssigneeId,
			AssigneeName: assigns[i].AssigneeName, AssigneeEmail: assigns[i].AssigneeEmail,
			HospitalId: assigns[i].HospitalId, HospitalName: assigns[i].HospitalName,
			Status: assigns[i].Status, SubmissionId: assigns[i].SubmissionId,
			SubmissionStatus: assigns[i].SubmissionStatus, DeletionRevision: assigns[i].DeletionRevision(),
		})
	}
	return briefs, nil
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

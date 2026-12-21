package logic

import (
	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func (l *SurveyLogic) validateCollector(id int64) error {
	u, err := l.svcCtx.UserModel.FindById(l.ctx, id)
	if err != nil {
		return ErrInternal
	}
	if u == nil || u.Status != model.StatusApproved || u.Role != "collector" {
		return NewCodeError(400, "请选择已通过审核的采集员")
	}
	return nil
}

func validateAllocations(groups []types.SurveyCampaignAllocation) error {
	if len(groups) == 0 {
		return NewCodeError(400, "请至少选择一名采集员")
	}
	users, hospitals := map[int64]bool{}, map[int64]bool{}
	for _, group := range groups {
		if group.AssigneeId <= 0 || users[group.AssigneeId] {
			return NewCodeError(400, "请选择有效且不重复的采集员")
		}
		users[group.AssigneeId] = true
		if len(group.HospitalIds) == 0 {
			return NewCodeError(400, "每名采集员至少分配一家客户。由采集员自选客户时，请使用自由采集")
		}
		for _, id := range group.HospitalIds {
			if id <= 0 || hospitals[id] {
				return NewCodeError(400, "请检查客户是否有效或重复分配")
			}
			hospitals[id] = true
		}
	}
	return nil
}

func (l *SurveyLogic) prepareAllocations(tpl *model.SurveyTemplate, groups []types.SurveyCampaignAllocation) ([]int64, []model.SurveyAssignmentSpec, error) {
	if err := validateAllocations(groups); err != nil {
		return nil, nil, err
	}
	members := make([]int64, 0, len(groups))
	var specs []model.SurveyAssignmentSpec
	for _, group := range groups {
		if err := l.validateCollector(group.AssigneeId); err != nil {
			return nil, nil, err
		}
		members = append(members, group.AssigneeId)
		for _, id := range group.HospitalIds {
			h, err := l.svcCtx.HospitalModel.FindById(l.ctx, id)
			if err != nil {
				return nil, nil, ErrInternal
			}
			if h == nil {
				return nil, nil, NewCodeError(400, "客户不存在，请重新选择")
			}
			prefill, err := l.schemaAnswersFromHospital(tpl.Schema, h)
			if err != nil {
				l.Errorf("campaign hospital prefill: %v", err)
				return nil, nil, ErrInternal
			}
			specs = append(specs, model.SurveyAssignmentSpec{
				AssigneeID: group.AssigneeId, HospitalID: id, Prefill: prefill,
			})
		}
	}
	return members, specs, nil
}

func (l *SurveyLogic) AddCampaignAssignments(id int64, req *types.AddSurveyCampaignAssignmentsRequest) (*types.SurveyCampaignResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	c, err := l.svcCtx.SurveyModel.FindCampaignById(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	if c == nil {
		return nil, NewCodeError(404, "任务不存在")
	}
	if c.Status != "active" || c.DistributionMode != "hospital" {
		return nil, NewCodeError(409, "仅进行中的专项任务可追加分配")
	}
	members, specs, err := l.prepareCampaignAdditions(c, req.Allocations)
	if err != nil {
		return nil, err
	}
	c.MemberIDs = members
	switch err := l.svcCtx.SurveyModel.AddCampaignAssignments(l.ctx, c, specs); err {
	case nil:
		return l.GetCampaign(id)
	case model.ErrCampaignNotAssignable:
		return nil, NewCodeError(409, "任务已关闭，无法追加分配")
	case model.ErrHospitalAlreadyAssigned:
		return nil, NewCodeError(409, "客户已在该任务中分配，请重新打开任务核对")
	default:
		l.Errorf("add campaign assignments: %v", err)
		return nil, ErrInternal
	}
}

func (l *SurveyLogic) prepareCampaignAdditions(c *model.SurveyCampaign, groups []types.SurveyCampaignAllocation) ([]int64, []model.SurveyAssignmentSpec, error) {
	tpl, err := l.svcCtx.SurveyModel.FindTemplateById(l.ctx, c.TemplateId)
	if err != nil {
		return nil, nil, ErrInternal
	}
	if tpl == nil || tpl.Status != "active" {
		return nil, nil, NewCodeError(409, "问卷模板已停用")
	}
	return l.prepareAllocations(tpl, groups)
}

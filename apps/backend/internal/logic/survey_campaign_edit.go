package logic

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func validateCampaignEdits(req *types.UpdateSurveyCampaignRequest) error {
	req.Title = strings.TrimSpace(req.Title)
	if req.Title == "" || utf8.RuneCountInString(req.Title) > 200 {
		return NewCodeError(400, "请输入 1 至 200 字的任务名称")
	}
	seen := map[int64]bool{}
	for _, item := range req.Transfers {
		if item.AssignmentId <= 0 || item.AssigneeId <= 0 || seen[item.AssignmentId] {
			return NewCodeError(400, "请检查转交的客户和采集员")
		}
		seen[item.AssignmentId] = true
	}
	for _, id := range req.Removals {
		if id <= 0 || seen[id] {
			return NewCodeError(400, "请检查移除的客户是否重复或已转交")
		}
		seen[id] = true
	}
	if n := len(req.AnswerDeletions); n > 0 && req.DeletionConfirmation != fmt.Sprintf("删除%d份答卷", n) {
		return NewCodeError(400, "请输入正确的删除确认文字")
	}
	for _, item := range req.AnswerDeletions {
		if item.AssignmentId <= 0 || item.Revision == "" || seen[item.AssignmentId] {
			return NewCodeError(400, "请核对要删除的答卷，不能重复移除或同时转交")
		}
		seen[item.AssignmentId] = true
	}
	return nil
}

func (l *SurveyLogic) UpdateCampaign(id int64, req *types.UpdateSurveyCampaignRequest) (*types.SurveyCampaignResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	if err := validateCampaignEdits(req); err != nil {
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
		return nil, NewCodeError(409, "仅进行中的专项任务可以修改")
	}
	conflict := NewCodeError(409, "任务已变化，请重新打开后核对")
	if req.Revision != c.UpdatedAt.UTC().Format(time.RFC3339Nano) {
		return nil, conflict
	}
	c.Title = req.Title
	c.MemberIDs = nil
	edits := model.CampaignEdits{Transfers: map[int64]int64{}, Removals: req.Removals}
	for _, item := range req.AnswerDeletions {
		edits.AnswerDeletions = append(edits.AnswerDeletions, model.SurveyAnswerDeletion{
			AssignmentID: item.AssignmentId, Revision: item.Revision,
		})
	}
	if len(req.Additions) > 0 {
		c.MemberIDs, edits.Additions, err = l.prepareCampaignAdditions(c, req.Additions)
		if err != nil {
			return nil, err
		}
	}
	validated := map[int64]bool{}
	for _, item := range req.Transfers {
		if !validated[item.AssigneeId] {
			if err := l.validateCollector(item.AssigneeId); err != nil {
				return nil, err
			}
			validated[item.AssigneeId] = true
			c.MemberIDs = append(c.MemberIDs, item.AssigneeId)
		}
		edits.Transfers[item.AssignmentId] = item.AssigneeId
	}
	switch err := l.svcCtx.SurveyModel.UpdateCampaign(l.ctx, c, edits); err {
	case nil:
		return l.GetCampaign(id)
	case model.ErrCampaignChanged:
		return nil, conflict
	case model.ErrAssignmentStarted:
		return nil, NewCodeError(409, "该客户已开始填写，请重新打开任务核对")
	case model.ErrAnswerChanged:
		return nil, NewCodeError(409, "答卷已更新或无法删除，请重新打开任务核对")
	case model.ErrCampaignEmpty:
		return nil, NewCodeError(400, "请至少保留一家客户")
	case model.ErrHospitalAlreadyAssigned:
		return nil, NewCodeError(409, "客户已在该任务中分配，请重新打开任务核对")
	default:
		l.Errorf("update campaign: %v", err)
		return nil, ErrInternal
	}
}

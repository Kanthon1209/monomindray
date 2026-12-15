package logic

import (
	"strings"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

type hospitalPublishPlan struct {
	Existing   *model.Hospital
	After      model.Hospital
	Attributes map[string]string
	Metrics    map[string]string
	DeviceRows []map[string]any
	Answers    map[string]any
}

func (l *SurveyLogic) PreviewApproveSubmission(id int64, req *types.ReviewSurveySubmissionRequest) (*types.ApproveSurveyPreviewResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	sub, a, err := l.loadPendingSubmission(id)
	if err != nil {
		return nil, err
	}

	// In-memory only: preview must not persist answers or write customer data.
	if req != nil && req.Answers != nil {
		answers, err := l.prepareAdminReviewAnswers(a, req.Answers)
		if err != nil {
			return nil, err
		}
		sub.Answers = answers
		if hid, err := l.resolveSubmissionHospitalID(a, req.HospitalId, answers); err != nil {
			return nil, err
		} else if hid != nil && *hid > 0 {
			sub.HospitalId = hid
		}
	}

	plan, err := l.buildHospitalPublishPlan(a, sub)
	if err != nil {
		return nil, err
	}

	targetID := int64(0)
	if plan.Existing != nil {
		targetID = plan.Existing.Id
	}
	if err := l.rejectHospitalNameConflict(targetID, plan.After.Name, plan.After.Province, plan.After.City); err != nil {
		return nil, err
	}
	if err := l.validatePublishPlan(plan); err != nil {
		return nil, err
	}

	loc := strings.TrimSpace(strings.Join([]string{plan.After.Province, plan.After.City}, " "))
	hospital := types.ApprovePreviewHospital{
		Name:     plan.After.Name,
		Province: plan.After.Province,
		City:     plan.After.City,
	}
	if plan.Existing != nil {
		hospital.Id = plan.Existing.Id
		if hospital.Name == "" {
			hospital.Name = plan.Existing.Name
		}
	}

	if plan.Existing == nil {
		msg := "通过后将新建客户「" + hospital.Name + "」"
		if loc != "" {
			msg += "（" + loc + "）"
		}
		msg += "。"
		return &types.ApproveSurveyPreviewResponse{
			Action:          "create",
			RequiresConfirm: false,
			Message:         msg,
			Hospital:        hospital,
			Changes:         []types.ApprovePreviewChange{},
		}, nil
	}

	changes, err := l.diffHospitalPublishPlan(plan)
	if err != nil {
		return nil, err
	}
	if changes == nil {
		changes = []types.ApprovePreviewChange{}
	}
	msg := "通过后将更新客户「" + hospital.Name + "」"
	if loc != "" {
		msg += "（" + loc + "）"
	}
	msg += "的已有资料。"
	requires := len(changes) > 0
	if requires {
		msg = "通过后将覆盖客户「" + hospital.Name + "」"
		if loc != "" {
			msg += "（" + loc + "）"
		}
		msg += "的已有资料，请核对变更后再确认。"
	}
	return &types.ApproveSurveyPreviewResponse{
		Action:          "update",
		RequiresConfirm: requires,
		Message:         msg,
		Hospital:        hospital,
		Changes:         changes,
	}, nil
}

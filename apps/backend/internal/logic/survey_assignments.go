package logic

import (
	"strings"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func (l *SurveyLogic) ListMyAssignments(req *types.ListMySurveyAssignmentsRequest) (*types.ListMySurveyAssignmentsResponse, error) {
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	return l.listAssignmentsFor(uid, req.Status, req.Page, req.PageSize)
}

func (l *SurveyLogic) listAssignmentsFor(uid int64, status string, page, size int) (*types.ListMySurveyAssignmentsResponse, error) {
	if uid <= 0 {
		return nil, ErrForbidden
	}
	if page <= 0 {
		page = 1
	}
	if size <= 0 {
		size = 50
	}
	items, total, err := l.svcCtx.SurveyModel.ListAssignments(l.ctx, model.SurveyAssignmentFilter{
		AssigneeId: uid, Status: status, Limit: size, Offset: (page - 1) * size,
	})
	if err != nil {
		return nil, ErrInternal
	}
	out := make([]types.SurveyAssignmentInfo, 0, len(items))
	for i := range items {
		item := &items[i]
		if item.HospitalName == "" && len(item.ListAnswers) > 0 {
			item.HospitalName = extractHospitalNameFromAnswers(item.Schema, item.ListAnswers)
		}
		info := toSurveyAssignmentInfo(item, nil, "")
		// The list groups all records. Only the detail endpoint needs the full form.
		info.Schema = nil
		out = append(out, info)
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
	if a.AssigneeId != uid {
		return nil, ErrForbidden
	}
	return l.assignmentForm(a)
}

func (l *SurveyLogic) assignmentForm(a *model.SurveyAssignment) (*types.SurveyAssignmentResponse, error) {
	var answers map[string]any
	var note string
	if sub, err := l.svcCtx.SurveyModel.FindSubmissionByAssignment(l.ctx, a.Id); err != nil {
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
		if strings.Contains(err.Error(), "catalog_inactive_selection") || strings.Contains(err.Error(), "catalog_deleted_reference") {
			return nil, NewCodeError(409, "所选科目或检测项目已停用，请刷新后重新选择")
		}
		if err == model.ErrAssignmentChanged {
			return nil, NewCodeError(409, "任务分配或状态已变化，请刷新任务列表")
		}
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
	if openHospital && (hid == nil || *hid <= 0) {
		ansName := extractHospitalNameFromAnswers(a.Schema, answers)
		if ansName == "" {
			return nil, NewCodeError(400, "请填写医院名称")
		}
		if err := validateNewSurveyHospitalName(ansName); err != nil {
			return nil, err
		}
	}
	sub, err := l.svcCtx.SurveyModel.Submit(l.ctx, id, uid, answers, hid)
	if err != nil {
		if strings.Contains(err.Error(), "catalog_inactive_selection") || strings.Contains(err.Error(), "catalog_deleted_reference") {
			return nil, NewCodeError(409, "所选科目或检测项目已停用，请刷新后重新选择")
		}
		if err == model.ErrAssignmentChanged {
			return nil, NewCodeError(409, "任务分配或状态已变化，请刷新任务列表")
		}
		if strings.Contains(err.Error(), "locked") {
			return nil, NewCodeError(409, "答卷已提交，请返回任务列表查看")
		}
		l.Errorf("submit: %v", err)
		return nil, ErrInternal
	}

	resp := &types.SurveySubmissionResponse{Submission: toSurveySubmissionInfo(sub)}
	// A corrected submission belongs to an existing record, not a new collection.
	if shouldContinueCollection(a) {
		nextID, err := l.svcCtx.SurveyModel.CreateOpenAssignment(l.ctx, a.CampaignId, a.AssigneeId)
		if err != nil {
			l.Errorf("prepare next open assignment: %v", err)
		} else if nextID > 0 {
			resp.NextAssignmentId = &nextID
		}
	}
	return resp, nil
}

func shouldContinueCollection(a *model.SurveyAssignment) bool {
	return a.DistributionMode == "collector_open" && a.CampaignStatus == "active" &&
		a.Status != "rejected" && (a.HospitalId == nil || *a.HospitalId <= 0)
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
	if a.Status == "cancelled" || a.CampaignStatus == "closed" {
		return nil, NewCodeError(409, "任务已结束，无法修改")
	}
	return a, nil
}

func (l *SurveyLogic) DeleteMySubmission(id int64) error {
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return ErrUnauthorized
	}
	switch err := l.svcCtx.SurveyModel.DeleteOpenSubmission(l.ctx, id, uid); err {
	case nil:
		return nil
	case model.ErrSubmissionBusy:
		return NewCodeError(409, "答卷正在审核，请稍后刷新")
	case model.ErrSubmissionNotDeletable:
		return NewCodeError(409, "该答卷已无法删除，请刷新列表")
	default:
		l.Errorf("delete personal survey submission: %v", err)
		return ErrInternal
	}
}

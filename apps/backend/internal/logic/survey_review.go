package logic

import (
	"strings"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"

	"github.com/jackc/pgx/v5"
)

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

	// Approval writes customer data before marking the submission approved.
	unlock, err := l.svcCtx.SurveyModel.LockSubmissionApproval(l.ctx, id)
	if err == model.ErrSubmissionBusy {
		return nil, NewCodeError(409, "答卷正在处理，请稍后重试")
	}
	if err != nil {
		return nil, ErrInternal
	}
	defer unlock()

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

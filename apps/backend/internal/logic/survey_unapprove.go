package logic

import (
	"encoding/json"

	"mindray/internal/authx"
	"mindray/internal/types"

	"github.com/jackc/pgx/v5"
)

func (l *SurveyLogic) UnapproveSubmission(id int64) (*types.UnapproveSurveySubmissionResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil || uid <= 0 {
		return nil, ErrUnauthorized
	}
	sub, err := l.svcCtx.SurveyModel.FindSubmissionById(l.ctx, id)
	if err != nil {
		l.Errorf("unapprove find submission: %v", err)
		return nil, ErrInternal
	}
	if sub == nil {
		return nil, NewCodeError(404, "答卷不存在")
	}
	if sub.Status != "approved" {
		return nil, NewCodeError(409, "仅能撤销已通过的答卷")
	}

	raw, err := l.svcCtx.SurveyModel.FindApprovalSnapshot(l.ctx, id)
	if err != nil {
		l.Errorf("find approval snapshot: %v", err)
		return nil, ErrInternal
	}
	if len(raw) == 0 {
		if err := l.svcCtx.SurveyModel.UnapproveSubmission(l.ctx, id, uid, sub.HospitalId); err != nil {
			if err == pgx.ErrNoRows {
				return nil, NewCodeError(409, "仅能撤销已通过的答卷")
			}
			l.Errorf("unapprove without snapshot: %v", err)
			return nil, ErrInternal
		}
		return l.unapproveResult(id, publishRollbackUnavailable, "答卷已回到待审核，但此次通过时未保存客户资料快照，无法自动回滚已发布的客户数据。请人工核对。")
	}

	var snap approvalSnapshot
	if err := json.Unmarshal(raw, &snap); err != nil {
		l.Errorf("parse approval snapshot: %v", err)
		return nil, NewCodeError(500, "撤销快照无法解析")
	}

	if !snap.HospitalCreated {
		later, err := l.svcCtx.SurveyModel.CountLaterApprovedOnHospital(l.ctx, snap.PublishedHospitalId, id, sub.ReviewedAt)
		if err != nil {
			l.Errorf("count later approved: %v", err)
			return nil, ErrInternal
		}
		if later > 0 {
			return nil, NewCodeError(409, "该客户在此次通过之后又有已通过的答卷，撤销会覆盖较新的客户资料。请先撤销较新的答卷。")
		}
		if err := l.restoreHospitalPublishState(snap.PublishedHospitalId, &snap); err != nil {
			l.Errorf("restore hospital publish state: %v", err)
			return nil, err
		}
		if err := l.svcCtx.SurveyModel.UnapproveSubmission(l.ctx, id, uid, snap.PreviousHospitalId); err != nil {
			if err == pgx.ErrNoRows {
				return nil, NewCodeError(409, "仅能撤销已通过的答卷")
			}
			l.Errorf("unapprove after restore: %v", err)
			return nil, ErrInternal
		}
		return l.unapproveResult(id, publishRollbackRestored, "答卷已回到待审核，客户资料已恢复到此次通过前的状态。")
	}

	unsafe, reason, err := l.createdHospitalInUse(snap.PublishedHospitalId, id)
	if err != nil {
		l.Errorf("created hospital in-use check: %v", err)
		return nil, ErrInternal
	}
	if err := l.svcCtx.SurveyModel.UnapproveSubmission(l.ctx, id, uid, snap.PreviousHospitalId); err != nil {
		if err == pgx.ErrNoRows {
			return nil, NewCodeError(409, "仅能撤销已通过的答卷")
		}
		l.Errorf("unapprove before hospital delete: %v", err)
		return nil, ErrInternal
	}
	if unsafe {
		msg := "答卷已回到待审核，但此次通过时新建的客户仍被其他答卷、任务或商机引用，已保留该客户资料。"
		if reason != "" {
			msg = reason
		}
		return l.unapproveResult(id, publishRollbackSkippedInUse, msg)
	}
	if snap.PublishedHospitalId > 0 {
		if err := l.svcCtx.HospitalModel.Delete(l.ctx, snap.PublishedHospitalId); err != nil {
			l.Errorf("delete created hospital: %v", err)
			return l.unapproveResult(id, publishRollbackSkippedInUse, "答卷已回到待审核，但此次通过时新建的客户无法删除（可能仍被引用），已保留该客户资料。")
		}
	}
	return l.unapproveResult(id, publishRollbackHospitalDeleted, "答卷已回到待审核，此次通过时新建的客户已删除。")
}

func (l *SurveyLogic) unapproveResult(id int64, rollback, message string) (*types.UnapproveSurveySubmissionResponse, error) {
	sub, err := l.svcCtx.SurveyModel.FindSubmissionById(l.ctx, id)
	if err != nil || sub == nil {
		l.Errorf("reload unapproved submission: %v", err)
		return nil, ErrInternal
	}
	return &types.UnapproveSurveySubmissionResponse{
		Submission:      toSurveySubmissionInfo(sub),
		PublishRollback: rollback,
		Message:         message,
	}, nil
}

func (l *SurveyLogic) createdHospitalInUse(hospitalID, excludeSubmissionID int64) (bool, string, error) {
	if hospitalID <= 0 {
		return false, "", nil
	}
	subs, err := l.svcCtx.SurveyModel.CountSubmissionsByHospital(l.ctx, hospitalID, excludeSubmissionID)
	if err != nil {
		return false, "", err
	}
	assigns, err := l.svcCtx.SurveyModel.CountAssignmentsByHospital(l.ctx, hospitalID)
	if err != nil {
		return false, "", err
	}
	// cases was dropped in 010_drop_cases.sql; do not query it.
	if subs > 0 || assigns > 0 {
		return true, "答卷已回到待审核，但此次通过时新建的客户仍被其他答卷或任务引用，已保留该客户资料。", nil
	}
	return false, "", nil
}

package logic

import (
	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func (l *SurveyLogic) previewAdmin() (int64, error) {
	if err := requireAdminCtx(l.ctx); err != nil {
		return 0, err
	}
	id, err := authx.UserIDFromCtx(l.ctx)
	if err != nil || id <= 0 {
		return 0, ErrUnauthorized
	}
	u, err := l.svcCtx.UserModel.FindById(l.ctx, id)
	if err != nil {
		return 0, ErrInternal
	}
	if u == nil || u.Status != model.StatusApproved || u.Role != "admin" {
		return 0, ErrForbidden
	}
	return id, nil
}

func (l *SurveyLogic) UnlockSurveyPreview(req *types.UnlockSurveyPreviewRequest) (*types.SurveyPreviewCollectorsResponse, string, error) {
	uid, err := l.previewAdmin()
	if err != nil {
		return nil, "", err
	}
	token, err := l.svcCtx.SurveyPreview.Unlock(uid, req.Password)
	switch err {
	case nil:
	case authx.ErrPreviewLimited:
		return nil, "", NewCodeError(429, "尝试次数过多，请稍后再试")
	case authx.ErrPreviewDenied:
		return nil, "", NewCodeError(403, "无法进入，请核对查看密码")
	default:
		return nil, "", ErrInternal
	}
	out := &types.SurveyPreviewCollectorsResponse{Items: []types.SurveyPreviewCollector{}}
	for offset := 0; ; {
		users, total, err := l.svcCtx.UserModel.List(l.ctx, model.UserListFilter{
			Status: model.StatusApproved, Role: "collector", Limit: 100, Offset: offset,
		})
		if err != nil {
			return nil, "", ErrInternal
		}
		for _, user := range users {
			out.Items = append(out.Items, types.SurveyPreviewCollector{Id: user.Id, Name: user.Name, Email: user.Email})
		}
		offset += len(users)
		if len(users) == 0 || int64(offset) >= total {
			break
		}
	}
	l.Infof("survey preview opened by admin=%d", uid)
	return out, token, nil
}

func (l *SurveyLogic) allowPreview(token string, collectorID int64) error {
	uid, err := l.previewAdmin()
	if err != nil {
		return err
	}
	if !l.svcCtx.SurveyPreview.Allowed(uid, token) {
		return NewCodeError(403, "查看已结束，请重新验证")
	}
	if collectorID <= 0 {
		return ErrForbidden
	}
	user, err := l.svcCtx.UserModel.FindById(l.ctx, collectorID)
	if err != nil {
		return ErrInternal
	}
	if user == nil || user.Role != "collector" || user.Status != model.StatusApproved {
		return ErrForbidden
	}
	l.Infof("survey preview admin=%d collector=%d", uid, collectorID)
	return nil
}

func (l *SurveyLogic) ListSurveyPreviewTasks(token string, req *types.SurveyPreviewTasksRequest) (*types.ListMySurveyAssignmentsResponse, error) {
	if err := l.allowPreview(token, req.CollectorId); err != nil {
		return nil, err
	}
	return l.listAssignmentsFor(req.CollectorId, "", req.Page, 100)
}

func (l *SurveyLogic) GetSurveyPreviewForm(token string, req *types.SurveyPreviewFormRequest) (*types.SurveyAssignmentResponse, error) {
	if err := l.allowPreview(token, req.CollectorId); err != nil {
		return nil, err
	}
	a, err := l.svcCtx.SurveyModel.FindAssignmentById(l.ctx, req.Id)
	if err != nil {
		return nil, ErrInternal
	}
	if a == nil || a.AssigneeId != req.CollectorId {
		return nil, NewCodeError(404, "任务已变化，请刷新列表")
	}
	return l.assignmentForm(a)
}

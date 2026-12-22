package logic

import (
	"context"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/svc"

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

func (l *SurveyLogic) approvedAdminID() (int64, error) {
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

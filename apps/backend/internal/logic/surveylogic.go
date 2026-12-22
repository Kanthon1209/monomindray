package logic

import (
	"context"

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

func (l *SurveyLogic) approvedAdminID() (int64, error) { return approvedAdminID(l.ctx, l.svcCtx) }

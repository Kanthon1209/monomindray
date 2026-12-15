package logic

import (
	"context"

	"mindray/internal/svc"

	"github.com/zeromicro/go-zero/core/logx"
)

type EqaLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewEqaLogic(ctx context.Context, svcCtx *svc.ServiceContext) *EqaLogic {
	return &EqaLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}

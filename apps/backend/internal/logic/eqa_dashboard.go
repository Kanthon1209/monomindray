package logic

import (
	"strings"
	"time"

	"mindray/internal/authx"
	"mindray/internal/types"
)

func (l *EqaLogic) Dashboard(req *types.EqaDashboardRequest) (*types.EqaDashboardResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	stats, err := l.svcCtx.EqaModel.Dashboard(l.ctx, int(req.Year))
	if err != nil {
		l.Errorf("dashboard: %v", err)
		return nil, ErrInternal
	}
	resp := &types.EqaDashboardResponse{
		Year: req.Year, TotalParticipations: stats.TotalParticipations,
		CoverageHospitals: stats.CoverageHospitals,
		ByScope:           make([]types.EqaScopeCount, 0), TopItems: make([]types.EqaItemCount, 0),
		OwnerProgress: make([]types.EqaOwnerProgress, 0),
	}
	if resp.Year <= 0 {
		resp.Year = int64(time.Now().Year())
	}
	{
		scopeCount := map[string]int64{"national": 0, "provincial": 0}
		for _, s := range stats.ByScope {
			scope := strings.TrimSpace(s.Scope)
			if scope == "" {
				continue
			}
			scopeCount[scope] = s.Count
		}
		for _, scope := range []string{"national", "provincial"} {
			resp.ByScope = append(resp.ByScope, types.EqaScopeCount{Scope: scope, Count: scopeCount[scope]})
		}
	}
	for _, s := range stats.TopItems {
		resp.TopItems = append(resp.TopItems, types.EqaItemCount{FieldCode: s.FieldCode, FieldName: s.FieldName, Count: s.Count})
	}
	for _, s := range stats.OwnerProgress {
		op := types.EqaOwnerProgress{OwnerName: s.OwnerName, Participation: s.Participation, ItemCount: s.ItemCount}
		if s.OwnerUserId != nil {
			op.OwnerUserId = *s.OwnerUserId
		}
		resp.OwnerProgress = append(resp.OwnerProgress, op)
	}
	return resp, nil
}

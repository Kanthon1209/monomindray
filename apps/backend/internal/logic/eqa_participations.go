package logic

import (
	"strings"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func (l *EqaLogic) ListParticipations(req *types.ListEqaParticipationsRequest) (*types.ListEqaParticipationsResponse, error) {
	role := authx.RoleFromCtx(l.ctx)
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return nil, ErrUnauthorized
	}
	ownerID := req.OwnerUserId
	if role != "admin" {
		ownerID = uid // collectors only see own
	}
	page, pageSize := req.Page, req.PageSize
	if page <= 0 {
		page = 1
	}
	if pageSize <= 0 {
		pageSize = 50
	}
	items, total, err := l.svcCtx.EqaModel.ListParticipations(l.ctx, int(req.Year), strings.TrimSpace(req.Scope), req.HospitalId, ownerID, strings.TrimSpace(req.FieldCode), int(pageSize), int((page-1)*pageSize))
	if err != nil {
		l.Errorf("list participations: %v", err)
		return nil, ErrInternal
	}
	out := make([]types.EqaParticipationInfo, 0, len(items))
	for i := range items {
		out = append(out, toEqaParticipationInfo(&items[i], nil))
	}
	return &types.ListEqaParticipationsResponse{Total: total, Items: out}, nil
}

func (l *EqaLogic) GetParticipation(id int64) (*types.EqaParticipationResponse, error) {
	if _, err := authx.UserIDFromCtx(l.ctx); err != nil {
		return nil, ErrUnauthorized
	}
	p, err := l.svcCtx.EqaModel.FindParticipation(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	if p == nil {
		return nil, NewCodeError(404, "参评记录不存在")
	}
	if err := l.guardParticipationAccess(p); err != nil {
		return nil, err
	}
	items, err := l.svcCtx.EqaModel.ListItems(l.ctx, id)
	if err != nil {
		return nil, ErrInternal
	}
	infoItems := make([]types.EqaParticipationItemInfo, 0, len(items))
	for i := range items {
		infoItems = append(infoItems, types.EqaParticipationItemInfo{
			Id: items[i].Id, FieldCode: items[i].FieldCode, FieldName: items[i].FieldName, Value: items[i].Value,
		})
	}
	return &types.EqaParticipationResponse{Participation: toEqaParticipationInfo(p, infoItems)}, nil
}

func (l *EqaLogic) CreateParticipation(req *types.CreateEqaParticipationRequest) (*types.EqaParticipationResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	uid, _ := authx.UserIDFromCtx(l.ctx)
	scope := strings.TrimSpace(req.Scope)
	if scope != "national" && scope != "provincial" {
		return nil, NewCodeError(400, "scope 须为 national 或 provincial")
	}
	if req.HospitalId <= 0 || req.Year < 2000 {
		return nil, NewCodeError(400, "请填写有效的医院与年份")
	}
	h, err := l.svcCtx.HospitalModel.FindById(l.ctx, req.HospitalId)
	if err != nil || h == nil {
		return nil, NewCodeError(404, "医院不存在")
	}
	existing, err := l.svcCtx.EqaModel.FindParticipationByKey(l.ctx, req.HospitalId, int(req.Year), scope)
	if err != nil {
		return nil, ErrInternal
	}
	if existing != nil {
		return nil, NewCodeError(409, "该医院该年该范围参评记录已存在")
	}
	if err := l.validateSubjectSelection(0, req.Items); err != nil {
		return nil, err
	}
	var owner *int64
	if req.OwnerUserId > 0 {
		owner = &req.OwnerUserId
	}
	p, err := l.svcCtx.EqaModel.CreateParticipation(l.ctx, &model.EqaParticipation{
		HospitalId: req.HospitalId, Year: int(req.Year), Scope: scope, Tags: req.Tags, OwnerUserId: owner,
	})
	if err != nil {
		l.Errorf("create: %v", err)
		return nil, ErrInternal
	}
	if len(req.Items) > 0 {
		items := make([]model.EqaParticipationItem, 0, len(req.Items))
		for _, it := range req.Items {
			code := strings.TrimSpace(it.FieldCode)
			if code == "" {
				continue
			}
			items = append(items, model.EqaParticipationItem{FieldCode: code, Value: it.Value})
		}
		if err := l.svcCtx.EqaModel.ReplaceItems(l.ctx, p.Id, items); err != nil {
			l.Errorf("items: %v", err)
			return nil, ErrInternal
		}
	}
	hid, pid := p.HospitalId, p.Id
	_ = l.svcCtx.EqaModel.AddChangeLog(l.ctx, &pid, &hid, uid, "create", map[string]any{"year": p.Year, "scope": p.Scope})
	return l.GetParticipation(p.Id)
}

func (l *EqaLogic) UpdateParticipation(id int64, req *types.UpdateEqaParticipationRequest) (*types.EqaParticipationResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	uid, _ := authx.UserIDFromCtx(l.ctx)
	p, err := l.svcCtx.EqaModel.FindParticipation(l.ctx, id)
	if err != nil || p == nil {
		return nil, NewCodeError(404, "参评记录不存在")
	}
	if err := l.validateSubjectSelection(id, req.Items); err != nil {
		return nil, err
	}
	year := p.Year
	if req.Year > 0 {
		year = int(req.Year)
	}
	scope := p.Scope
	if s := strings.TrimSpace(req.Scope); s != "" {
		if s != "national" && s != "provincial" {
			return nil, NewCodeError(400, "无效 scope")
		}
		scope = s
	}
	owner := p.OwnerUserId
	if req.OwnerUserId > 0 {
		owner = &req.OwnerUserId
	} else if req.ClearOwner {
		owner = nil
	}
	tags := p.Tags
	if req.Tags != nil {
		tags = req.Tags
	}
	updated, err := l.svcCtx.EqaModel.UpdateParticipation(l.ctx, &model.EqaParticipation{
		Id: id, Year: year, Scope: scope, Tags: tags, OwnerUserId: owner,
	})
	if err != nil {
		return nil, ErrInternal
	}
	if req.Items != nil {
		items := make([]model.EqaParticipationItem, 0, len(req.Items))
		for _, it := range req.Items {
			code := strings.TrimSpace(it.FieldCode)
			if code == "" {
				continue
			}
			items = append(items, model.EqaParticipationItem{FieldCode: code, Value: it.Value})
		}
		if err := l.svcCtx.EqaModel.ReplaceItems(l.ctx, id, items); err != nil {
			return nil, ErrInternal
		}
	}
	hid, pid := updated.HospitalId, updated.Id
	_ = l.svcCtx.EqaModel.AddChangeLog(l.ctx, &pid, &hid, uid, "update", map[string]any{"year": year, "scope": scope})
	return l.GetParticipation(id)
}

func (l *EqaLogic) DeleteParticipation(id int64) (*types.OkResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	uid, _ := authx.UserIDFromCtx(l.ctx)
	p, err := l.svcCtx.EqaModel.FindParticipation(l.ctx, id)
	if err != nil || p == nil {
		return nil, NewCodeError(404, "参评记录不存在")
	}
	hid, pid := p.HospitalId, p.Id
	if err := l.svcCtx.EqaModel.DeleteParticipation(l.ctx, id); err != nil {
		return nil, ErrInternal
	}
	_ = l.svcCtx.EqaModel.AddChangeLog(l.ctx, &pid, &hid, uid, "delete", map[string]any{})
	return &types.OkResponse{Ok: true}, nil
}

func (l *EqaLogic) guardParticipationAccess(p *model.EqaParticipation) error {
	role := authx.RoleFromCtx(l.ctx)
	if role == "admin" {
		return nil
	}
	uid, err := authx.UserIDFromCtx(l.ctx)
	if err != nil {
		return ErrUnauthorized
	}
	if p.OwnerUserId != nil && *p.OwnerUserId == uid {
		return nil
	}
	return ErrForbidden
}

func toEqaParticipationInfo(p *model.EqaParticipation, items []types.EqaParticipationItemInfo) types.EqaParticipationInfo {
	info := types.EqaParticipationInfo{
		Id: p.Id, HospitalId: p.HospitalId, HospitalName: p.HospitalName,
		Year: int64(p.Year), Scope: p.Scope, Tags: p.Tags, ItemCount: p.ItemCount,
		CreatedAt: formatTime(p.CreatedAt), UpdatedAt: formatTime(p.UpdatedAt),
		Items: items,
	}
	if info.Tags == nil {
		info.Tags = []string{}
	}
	if items == nil {
		info.Items = []types.EqaParticipationItemInfo{}
	}
	if p.OwnerUserId != nil {
		info.OwnerUserId = *p.OwnerUserId
		info.OwnerName = p.OwnerName
	}
	return info
}

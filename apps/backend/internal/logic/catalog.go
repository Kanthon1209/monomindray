package logic

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"mindray/internal/model"
	"mindray/internal/svc"
	"mindray/internal/types"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/zeromicro/go-zero/core/logx"
)

type CatalogLogic struct {
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCatalogLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CatalogLogic {
	return &CatalogLogic{ctx, svcCtx}
}

func validateCatalogDomain(domain string) error {
	if domain != "eqa" && domain != "assay" {
		return NewCodeError(400, "请选择要管理的目录")
	}
	return nil
}

func (l *CatalogLogic) Impact(req *types.CatalogImpactRequest) (*types.CatalogImpactResponse, error) {
	if _, err := approvedAdminID(l.ctx, l.svcCtx); err != nil {
		return nil, err
	}
	if err := validateCatalogDomain(req.Domain); err != nil {
		return nil, err
	}
	i, err := l.svcCtx.MasterDataModel.CatalogImpact(l.ctx, req.Domain, strings.TrimSpace(req.Code))
	if err != nil {
		return nil, catalogError(l.ctx, err)
	}
	return &types.CatalogImpactResponse{
		Name: i.Name, Status: i.Status, Legacy: i.Reason == "legacy", CanDelete: i.CanDelete(),
		Children: i.Children, Hospitals: i.Hospitals, Devices: i.Devices, Participations: i.Participations,
		Submissions: i.Submissions, Snapshots: i.Snapshots, Templates: i.Templates, Campaigns: i.Campaigns,
		Archives: i.Archives, Changes: i.Changes,
	}, nil
}

func (l *CatalogLogic) Change(req *types.CatalogChangeRequest) error {
	id, err := approvedAdminID(l.ctx, l.svcCtx)
	if err != nil {
		return err
	}
	if err := validateCatalogDomain(req.Domain); err != nil {
		return err
	}
	if req.Action != "disable" && req.Action != "restore" && req.Action != "delete" {
		return NewCodeError(400, "请选择有效的操作")
	}
	if err := l.svcCtx.MasterDataModel.ChangeCatalog(l.ctx, id, req.Domain, strings.TrimSpace(req.Code), req.Action, req.Confirmation); err != nil {
		return catalogError(l.ctx, err)
	}
	return nil
}

func (l *CatalogLogic) History(req *types.CatalogHistoryRequest) (*types.CatalogHistoryResponse, error) {
	if _, err := approvedAdminID(l.ctx, l.svcCtx); err != nil {
		return nil, err
	}
	if err := validateCatalogDomain(req.Domain); err != nil {
		return nil, err
	}
	if req.Before < 0 {
		return nil, NewCodeError(400, "分页无效")
	}
	rows, err := l.svcCtx.MasterDataModel.CatalogHistory(l.ctx, req.Domain, req.Before)
	if err != nil {
		return nil, catalogError(l.ctx, err)
	}
	out := &types.CatalogHistoryResponse{Items: make([]types.CatalogEventInfo, 0, len(rows))}
	if len(rows) > 50 {
		rows = rows[:50]
		out.Next = rows[49].ID
	}
	for _, r := range rows {
		out.Items = append(out.Items, types.CatalogEventInfo{ID: r.ID, Code: r.Code, Action: r.Action, Actor: r.Actor, OldName: r.OldName, NewName: r.NewName, OldSort: r.OldSort, NewSort: r.NewSort, At: formatTime(r.At)})
	}
	return out, nil
}

func catalogError(ctx context.Context, err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return NewCodeError(404, "条目不存在")
	}
	var dbErr *pgconn.PgError
	if errors.As(err, &dbErr) {
		switch dbErr.Message {
		case "catalog_admin_required":
			return ErrForbidden
		case "catalog_confirmation_required":
			err = model.ErrCatalogConfirmation
		case "catalog_children":
			err = model.ErrCatalogChildren
		case "catalog_protected":
			err = model.ErrCatalogProtected
		case "catalog_invalid_parent":
			err = model.ErrCatalogParent
		case "catalog_immutable":
			err = model.ErrCatalogImmutable
		}
		switch dbErr.Code {
		case "23503":
			err = model.ErrCatalogProtected
		case "23505":
			return NewCodeError(http.StatusConflict, "编码已使用，请使用新编码")
		case "40P01", "40001":
			err = model.ErrCatalogState
		}
	}
	for _, e := range []error{model.ErrCatalogConfirmation, model.ErrCatalogChildren, model.ErrCatalogProtected, model.ErrCatalogParent, model.ErrCatalogImmutable, model.ErrCatalogState} {
		if errors.Is(err, e) {
			return NewCodeError(http.StatusConflict, e.Error())
		}
	}
	logx.WithContext(ctx).Errorf("catalog operation: %v", err)
	return ErrInternal
}

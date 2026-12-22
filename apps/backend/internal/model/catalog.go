package model

import (
	"context"
	"errors"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type CatalogModel interface {
	CatalogImpact(ctx context.Context, domain, code string) (*CatalogImpact, error)
	ChangeCatalog(ctx context.Context, actor int64, domain, code, action, confirmation string) error
	CatalogHistory(ctx context.Context, domain string, before int64) ([]CatalogEvent, error)
}

type CatalogImpact struct {
	Name, Status, Reason                         string
	Children, Hospitals, Devices, Participations int64
	Submissions, Snapshots, Templates, Campaigns int64
	Archives, Changes                            int64
}

func (i CatalogImpact) CanDelete() bool {
	return i.Reason == "unused" && i.Children+i.Hospitals+i.Devices+i.Participations+i.Submissions+i.Snapshots+i.Templates+i.Campaigns+i.Archives+i.Changes == 0
}

type CatalogEvent struct {
	ID                                    int64
	Code, Action, Actor, OldName, NewName string
	OldSort, NewSort                      int
	At                                    time.Time
}

var (
	ErrCatalogConfirmation = errors.New("请输入完整名称确认")
	ErrCatalogProtected    = errors.New("存在下级或使用记录，无法永久删除")
	ErrCatalogChildren     = errors.New("仍有下级，无法停用")
	ErrCatalogState        = errors.New("项目状态已变化，请刷新后重试")
	ErrCatalogImmutable    = errors.New("不能更改编码、层级或状态，请通过管理入口停用或恢复")
	ErrCatalogParent       = errors.New("上级已停用，不能新增下级")
)

// Transaction-local settings cannot escape into subsequent requests on the pool.
func catalogWrite(ctx context.Context, pool *pgxpool.Pool, actor int64, confirmation string, fn func(pgx.Tx) error) error {
	if actor <= 0 {
		return ErrCatalogState
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('mindray.catalog_actor',$1,true),set_config('mindray.catalog_confirmation',$2,true)`, strconv.FormatInt(actor, 10), confirmation); err != nil {
			return err
		}
		return fn(tx)
	})
}

func catalogTable(domain string) (string, error) {
	switch domain {
	case "assay":
		return "assay_projects", nil
	case "eqa":
		return "field_registry", nil
	}
	return "", ErrCatalogState
}

func readCatalogImpact(ctx context.Context, db interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, domain, code string) (*CatalogImpact, error) {
	table, err := catalogTable(domain)
	if err != nil {
		return nil, err
	}
	var i CatalogImpact
	err = db.QueryRow(ctx, `SELECT n.name,n.status,g.reason,u.* FROM `+table+` n
 JOIN catalog_guard g ON g.code=n.code AND g.domain=$1
 CROSS JOIN catalog_usage($1,$2) u WHERE n.code=$2`, domain, code).Scan(
		&i.Name, &i.Status, &i.Reason, &i.Children, &i.Hospitals, &i.Devices, &i.Participations, &i.Submissions, &i.Snapshots, &i.Templates, &i.Campaigns, &i.Archives, &i.Changes)
	return &i, err
}

func (m *masterDataModel) CatalogImpact(ctx context.Context, domain, code string) (*CatalogImpact, error) {
	return readCatalogImpact(ctx, m.conn, domain, code)
}

func (m *masterDataModel) ChangeCatalog(ctx context.Context, actor int64, domain, code, action, confirmation string) error {
	table, err := catalogTable(domain)
	if err != nil {
		return err
	}
	return catalogWrite(ctx, m.conn, actor, confirmation, func(tx pgx.Tx) error {
		// Lock before checking. Child creation also locks its parent, and every
		// first reference updates the guard in the same transaction as the write.
		var name, status string
		if err := tx.QueryRow(ctx, `SELECT name,status FROM `+table+` WHERE code=$1 FOR UPDATE`, code).Scan(&name, &status); err != nil {
			return err
		}
		if action != "restore" && (name == "" || confirmation != name) {
			return ErrCatalogConfirmation
		}
		switch action {
		case "delete":
			var reason string
			if err := tx.QueryRow(ctx, `SELECT reason FROM catalog_guard WHERE domain=$1 AND code=$2 FOR UPDATE`, domain, code).Scan(&reason); err != nil {
				return err
			}
			if reason != "unused" {
				return ErrCatalogProtected
			}
			i, err := readCatalogImpact(ctx, tx, domain, code)
			if err != nil {
				return err
			}
			if !i.CanDelete() {
				return ErrCatalogProtected
			}
			_, err = tx.Exec(ctx, `DELETE FROM `+table+` WHERE code=$1`, code)
			return err
		case "disable":
			if status != "active" {
				return ErrCatalogState
			}
			var children bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM `+table+` WHERE parent_code=$1)`, code).Scan(&children); err != nil {
				return err
			}
			if children {
				return ErrCatalogChildren
			}
			status = "inactive"
		case "restore":
			if status != "inactive" {
				return ErrCatalogState
			}
			status = "active"
		default:
			return ErrCatalogState
		}
		_, err := tx.Exec(ctx, `UPDATE `+table+` SET status=$2,updated_at=now() WHERE code=$1`, code, status)
		return err
	})
}

func (m *masterDataModel) CatalogHistory(ctx context.Context, domain string, before int64) ([]CatalogEvent, error) {
	rows, err := m.conn.Query(ctx, `SELECT id,code,action,actor_name,coalesce(old_name,''),coalesce(new_name,''),
 coalesce(old_sort,0),coalesce(new_sort,0),occurred_at FROM catalog_events
 WHERE domain=$1 AND ($2::bigint=0 OR id<$2) ORDER BY id DESC LIMIT 51`, domain, before)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return pgx.CollectRows(rows, pgx.RowToStructByPos[CatalogEvent])
}

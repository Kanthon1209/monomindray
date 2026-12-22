package model

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (m *eqaModel) ListFields(ctx context.Context) ([]FieldRegistry, error) {
	rows, err := m.conn.Query(ctx, `
		SELECT f.code, f.name, f.value_type, f.parent_code, COALESCE(f.enum_values, '[]'::jsonb),
		       f.sort_order, f.created_at, f.updated_at, f.status,
		       COALESCE((SELECT COUNT(*) FROM eqa_participation_items i WHERE i.field_code = f.code), 0)
		FROM field_registry f
		ORDER BY f.sort_order, f.code`)
	if err != nil {
		return nil, fmt.Errorf("list fields: %w", err)
	}
	defer rows.Close()
	out := make([]FieldRegistry, 0)
	for rows.Next() {
		var f FieldRegistry
		var enum []byte
		if err := rows.Scan(&f.Code, &f.Name, &f.ValueType, &f.ParentCode, &enum, &f.SortOrder, &f.CreatedAt, &f.UpdatedAt, &f.Status, &f.UsageCount); err != nil {
			return nil, err
		}
		f.EnumValues = json.RawMessage(enum)
		out = append(out, f)
	}
	return out, rows.Err()
}

func scanField(row pgx.Row) (*FieldRegistry, error) {
	var f FieldRegistry
	var enum []byte
	err := row.Scan(&f.Code, &f.Name, &f.ValueType, &f.ParentCode, &enum, &f.SortOrder, &f.CreatedAt, &f.UpdatedAt, &f.Status, &f.UsageCount)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	f.EnumValues = json.RawMessage(enum)
	return &f, nil
}

func (m *eqaModel) GetField(ctx context.Context, code string) (*FieldRegistry, error) {
	return scanField(m.conn.QueryRow(ctx, `
		SELECT f.code, f.name, f.value_type, f.parent_code, COALESCE(f.enum_values, '[]'::jsonb),
		       f.sort_order, f.created_at, f.updated_at, f.status,
		       COALESCE((SELECT COUNT(*) FROM eqa_participation_items i WHERE i.field_code = f.code), 0)
		FROM field_registry f WHERE f.code = $1`, code))
}

func (m *eqaModel) validateFieldInput(ctx context.Context, in FieldRegistryInput) (code, name, vt string, parentPtr *string, enumBytes json.RawMessage, err error) {
	code = strings.TrimSpace(in.Code)
	name = strings.TrimSpace(in.Name)
	vt = strings.TrimSpace(in.ValueType)
	parent := strings.TrimSpace(in.ParentCode)
	if name == "" {
		err = fmt.Errorf("名称不能为空")
		return
	}
	if code == "" {
		err = fmt.Errorf("编码不能为空")
		return
	}
	switch vt {
	case "":
		if parent == "" {
			vt = "group"
		} else {
			vt = "boolean"
		}
	case "boolean", "text", "number", "enum", "group":
	default:
		err = fmt.Errorf("无效的 value_type：%s", vt)
		return
	}
	if vt == "group" {
		if parent != "" {
			err = fmt.Errorf("分组节点不能有父节点")
			return
		}
	} else {
		if parent == "" {
			err = fmt.Errorf("科目必须选择父节点（国家/省级）")
			return
		}
		var p *FieldRegistry
		p, err = m.GetField(ctx, parent)
		if err != nil {
			return
		}
		if p == nil {
			err = fmt.Errorf("父节点不存在：%s", parent)
			return
		}
		if p.ValueType != "group" {
			err = fmt.Errorf("父节点必须是分组（group）")
			return
		}
		parentPtr = &parent
	}
	enums := in.EnumValues
	if enums == nil {
		enums = []string{}
	}
	var b []byte
	b, err = json.Marshal(enums)
	if err != nil {
		return
	}
	enumBytes = json.RawMessage(b)
	return
}

func (m *eqaModel) CreateField(ctx context.Context, actor int64, in FieldRegistryInput) (*FieldRegistry, error) {
	code, name, vt, parentPtr, enumBytes, err := m.validateFieldInput(ctx, in)
	if err != nil {
		return nil, err
	}
	err = catalogWrite(ctx, m.conn, actor, "", func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
		INSERT INTO field_registry (code, name, value_type, parent_code, enum_values, sort_order)
		VALUES ($1,$2,$3,$4,$5,$6)`,
			code, name, vt, parentPtr, []byte(enumBytes), in.SortOrder)
		return err
	})
	if err != nil {
		return nil, err
	}
	return m.GetField(ctx, code)
}

func (m *eqaModel) UpdateField(ctx context.Context, actor int64, code string, in FieldRegistryInput) (*FieldRegistry, error) {
	existing, err := m.GetField(ctx, code)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, nil
	}
	// Structural fields are immutable. Edits change the name and display order.
	if (in.Code != "" && strings.TrimSpace(in.Code) != existing.Code) ||
		(in.ValueType != "" && in.ValueType != existing.ValueType) ||
		(in.ParentCode != "" && (existing.ParentCode == nil || in.ParentCode != *existing.ParentCode)) {
		return nil, ErrCatalogImmutable
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, fmt.Errorf("名称不能为空")
	}
	err = catalogWrite(ctx, m.conn, actor, "", func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE field_registry SET name=$2,sort_order=$3 WHERE code=$1`, code, name, in.SortOrder)
		if err == nil && tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	return m.GetField(ctx, code)
}

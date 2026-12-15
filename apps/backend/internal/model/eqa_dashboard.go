package model

import (
	"context"
	"fmt"
)

func (m *eqaModel) Dashboard(ctx context.Context, year int) (*EqaDashboardStats, error) {
	stats := &EqaDashboardStats{}
	yearFilter := ""
	args := []any{}
	if year > 0 {
		args = append(args, year)
		yearFilter = fmt.Sprintf(" WHERE year = $%d", len(args))
	}
	if err := m.conn.QueryRow(ctx, `SELECT COUNT(*) FROM eqa_participation`+yearFilter, args...).Scan(&stats.TotalParticipations); err != nil {
		return nil, err
	}
	if err := m.conn.QueryRow(ctx, `SELECT COUNT(DISTINCT hospital_id) FROM eqa_participation`+yearFilter, args...).Scan(&stats.CoverageHospitals); err != nil {
		return nil, err
	}
	rows, err := m.conn.Query(ctx, `SELECT scope, COUNT(DISTINCT hospital_id) FROM eqa_participation`+yearFilter+` GROUP BY scope ORDER BY scope`, args...)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var s EqaScopeCount
		if err := rows.Scan(&s.Scope, &s.Count); err != nil {
			rows.Close()
			return nil, err
		}
		stats.ByScope = append(stats.ByScope, s)
	}
	rows.Close()

	itemArgs := []any{}
	itemJoin := ""
	if year > 0 {
		itemArgs = append(itemArgs, year)
		itemJoin = fmt.Sprintf(" JOIN eqa_participation p ON p.id = i.participation_id AND p.year = $%d", len(itemArgs))
	} else {
		itemJoin = " JOIN eqa_participation p ON p.id = i.participation_id"
	}
	rows, err = m.conn.Query(ctx, `
		SELECT i.field_code, COALESCE(f.name,i.field_code), COUNT(DISTINCT p.hospital_id)
		FROM eqa_participation_items i`+itemJoin+`
		LEFT JOIN field_registry f ON f.code = i.field_code
		WHERE i.value = TRUE
		GROUP BY i.field_code, f.name
		ORDER BY COUNT(DISTINCT p.hospital_id) DESC, i.field_code`, itemArgs...)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var it EqaItemCount
		if err := rows.Scan(&it.FieldCode, &it.FieldName, &it.Count); err != nil {
			rows.Close()
			return nil, err
		}
		stats.TopItems = append(stats.TopItems, it)
	}
	rows.Close()

	rows, err = m.conn.Query(ctx, `
		SELECT p.owner_user_id, COALESCE(u.name, '(未分配)'), COUNT(DISTINCT p.id),
		       COUNT(i.id) FILTER (WHERE i.value = TRUE)
		FROM eqa_participation p
		LEFT JOIN users u ON u.id = p.owner_user_id
		LEFT JOIN eqa_participation_items i ON i.participation_id = p.id
		`+func() string {
		if year > 0 {
			return "WHERE p.year = $1"
		}
		return ""
	}()+`
		GROUP BY p.owner_user_id, u.name
		ORDER BY COUNT(DISTINCT p.id) DESC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var o EqaOwnerProgress
		if err := rows.Scan(&o.OwnerUserId, &o.OwnerName, &o.Participation, &o.ItemCount); err != nil {
			return nil, err
		}
		stats.OwnerProgress = append(stats.OwnerProgress, o)
	}
	return stats, rows.Err()
}

package model

import (
	"context"
	"fmt"
	"strings"
)

// Each whitespace-separated term may appear anywhere in the name. Omitted
// characters within a term (e.g. 省) are tolerated, but their order is fixed.
func hospitalSearchPatterns(keyword string) (string, []string) {
	escape := strings.NewReplacer(`\`, `\\`, "%", "\\%", "_", "\\_")
	var terms []string
	for _, word := range strings.Fields(keyword) {
		letters := strings.Split(word, "")
		for i := range letters {
			letters[i] = escape.Replace(letters[i])
		}
		terms = append(terms, "%"+strings.Join(letters, "%")+"%")
	}
	return escape.Replace(keyword), terms
}

// Search matches only hospital names and customer codes, not location fields.
func (m *hospitalModel) Search(ctx context.Context, keyword string, limit int) ([]Hospital, error) {
	keyword = strings.TrimSpace(keyword)
	if keyword == "" {
		return []Hospital{}, nil
	}
	if limit <= 0 {
		limit = 30
	}
	if limit > 50 {
		limit = 50
	}
	literal, terms := hospitalSearchPatterns(keyword)
	rows, err := m.conn.Query(ctx, `
		SELECT h.id, h.name, h.province, h.city, h.district, h.level, h.type, h.status
		FROM hospitals h
		WHERE h.name ILIKE ALL($2::text[]) OR h.customer_code ILIKE ('%' || $1 || '%')
		ORDER BY
			CASE
				WHEN h.name ILIKE $1 OR h.customer_code ILIKE $1 THEN 0
				WHEN h.name ILIKE ($1 || '%') THEN 1
				WHEN h.name ILIKE ('%' || $1 || '%') THEN 2
				WHEN h.customer_code ILIKE ($1 || '%') THEN 3
				ELSE 4
			END,
			CASE WHEN h.status = 'active' THEN 0 ELSE 1 END,
			length(h.name),
			h.name
		LIMIT $3`, literal, terms, limit)
	if err != nil {
		return nil, fmt.Errorf("search hospitals: %w", err)
	}
	defer rows.Close()

	items := make([]Hospital, 0)
	for rows.Next() {
		var h Hospital
		if err := rows.Scan(
			&h.Id, &h.Name, &h.Province, &h.City, &h.District, &h.Level, &h.Type, &h.Status,
		); err != nil {
			return nil, fmt.Errorf("scan hospital search: %w", err)
		}
		items = append(items, h)
	}
	return items, rows.Err()
}

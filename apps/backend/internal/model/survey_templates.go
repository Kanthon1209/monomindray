package model

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (m *surveyModel) ListTemplates(ctx context.Context, activeOnly bool) ([]SurveyTemplate, error) {
	q := `
		SELECT id, code, title, description, schema, version, status, created_by, created_at, updated_at
		FROM survey_templates`
	args := []any{}
	if activeOnly {
		q += ` WHERE status = 'active'`
	}
	q += ` ORDER BY id`
	rows, err := m.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]SurveyTemplate, 0)
	for rows.Next() {
		t, err := scanTemplate(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *t)
	}
	return out, rows.Err()
}

func (m *surveyModel) FindTemplateById(ctx context.Context, id int64) (*SurveyTemplate, error) {
	row := m.conn.QueryRow(ctx, `
		SELECT id, code, title, description, schema, version, status, created_by, created_at, updated_at
		FROM survey_templates WHERE id=$1`, id)
	return scanTemplate(row)
}

func (m *surveyModel) FindTemplateByCode(ctx context.Context, code string) (*SurveyTemplate, error) {
	row := m.conn.QueryRow(ctx, `
		SELECT id, code, title, description, schema, version, status, created_by, created_at, updated_at
		FROM survey_templates WHERE code=$1`, code)
	return scanTemplate(row)
}

func (m *surveyModel) CreateTemplate(ctx context.Context, t *SurveyTemplate) (*SurveyTemplate, error) {
	if len(t.Schema) == 0 {
		t.Schema = json.RawMessage(`{"fields":[],"sections":["未分组"]}`)
	}
	status := t.Status
	if status == "" {
		status = "active"
	}
	row := m.conn.QueryRow(ctx, `
		INSERT INTO survey_templates (code, title, description, schema, version, status, created_by)
		VALUES ($1, $2, $3, $4::jsonb, 1, $5, $6)
		RETURNING id, code, title, description, schema, version, status, created_by, created_at, updated_at`,
		t.Code, t.Title, t.Description, []byte(t.Schema), status, t.CreatedBy,
	)
	return scanTemplate(row)
}

func (m *surveyModel) UpdateTemplate(
	ctx context.Context,
	id int64,
	title, description, status string,
	schema json.RawMessage,
	bumpVersion bool,
) (*SurveyTemplate, error) {
	if len(schema) == 0 {
		schema = json.RawMessage(`{"fields":[]}`)
	}
	versionExpr := "version"
	if bumpVersion {
		versionExpr = "version + 1"
	}
	row := m.conn.QueryRow(ctx, fmt.Sprintf(`
		UPDATE survey_templates
		SET title = $2,
		    description = $3,
		    status = $4,
		    schema = $5::jsonb,
		    version = %s,
		    updated_at = NOW()
		WHERE id = $1
		RETURNING id, code, title, description, schema, version, status, created_by, created_at, updated_at`, versionExpr),
		id, title, description, status, []byte(schema),
	)
	return scanTemplate(row)
}

func (m *surveyModel) ArchiveTemplate(ctx context.Context, id int64) (*SurveyTemplate, error) {
	row := m.conn.QueryRow(ctx, `
		UPDATE survey_templates
		SET status = 'archived',
		    updated_at = NOW()
		WHERE id = $1
		RETURNING id, code, title, description, schema, version, status, created_by, created_at, updated_at`, id)
	return scanTemplate(row)
}

func (m *surveyModel) CountCampaignsByTemplate(ctx context.Context, templateID int64, statuses []string) (int64, error) {
	q := `SELECT COUNT(*) FROM survey_campaigns WHERE template_id = $1`
	args := []any{templateID}
	if len(statuses) > 0 {
		ph := make([]string, 0, len(statuses))
		for _, s := range statuses {
			args = append(args, s)
			ph = append(ph, fmt.Sprintf("$%d", len(args)))
		}
		q += ` AND status IN (` + strings.Join(ph, ",") + `)`
	}
	var n int64
	err := m.conn.QueryRow(ctx, q, args...).Scan(&n)
	return n, err
}

func scanTemplate(row pgx.Row) (*SurveyTemplate, error) {
	var t SurveyTemplate
	var schema []byte
	err := row.Scan(&t.Id, &t.Code, &t.Title, &t.Description, &schema, &t.Version, &t.Status, &t.CreatedBy, &t.CreatedAt, &t.UpdatedAt)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	t.Schema = json.RawMessage(schema)
	return &t, nil
}

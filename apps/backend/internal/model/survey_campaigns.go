package model

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (m *surveyModel) CreateCampaignWithAssignments(ctx context.Context, c *SurveyCampaign, specs []SurveyAssignmentSpec) (int64, error) {
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	if c.Defaults == nil {
		c.Defaults = map[string]string{}
	}
	if c.LockedKeys == nil {
		c.LockedKeys = []string{}
	}
	defaultsJSON, err := json.Marshal(c.Defaults)
	if err != nil {
		return 0, err
	}
	lockedJSON, err := json.Marshal(c.LockedKeys)
	if err != nil {
		return 0, err
	}

	mode := strings.TrimSpace(c.DistributionMode)
	if mode == "" {
		mode = "hospital"
	}
	var id int64
	err = tx.QueryRow(ctx, `
		INSERT INTO survey_campaigns (template_id, title, description, due_at, status, created_by, defaults, locked_keys, distribution_mode)
		VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9) RETURNING id`,
		c.TemplateId, c.Title, c.Description, c.DueAt, c.Status, c.CreatedBy, defaultsJSON, lockedJSON, mode,
	).Scan(&id)
	if err != nil {
		return 0, err
	}
	if err := insertCampaignAssignments(ctx, tx, id, c, specs); err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return id, nil
}

const campaignSelect = `
		SELECT c.id, c.template_id, c.title, c.description, c.due_at, c.status, c.created_by, c.created_at, c.updated_at,
		       COALESCE(c.defaults, '{}'::jsonb), COALESCE(c.locked_keys, '[]'::jsonb),
		       COALESCE(c.distribution_mode, 'hospital'),
		       COALESCE(t.code,''), COALESCE(t.title,''),
		       (SELECT COUNT(*)::INT FROM survey_assignments a WHERE a.campaign_id = c.id),
		       (SELECT COUNT(*)::INT FROM survey_submissions s
		          JOIN survey_assignments a ON a.id = s.assignment_id
		          WHERE a.campaign_id = c.id AND s.status = 'approved'),
		       (SELECT COUNT(*)::INT FROM survey_submissions s
		          JOIN survey_assignments a ON a.id = s.assignment_id
		          WHERE a.campaign_id = c.id AND s.status = 'submitted'),
		       (SELECT COUNT(*)::INT FROM survey_submissions s
		          JOIN survey_assignments a ON a.id = s.assignment_id
		          WHERE a.campaign_id = c.id AND s.status = 'rejected'),
		       (SELECT COUNT(*)::INT FROM survey_assignments a
		          LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		          WHERE a.campaign_id = c.id
		            AND a.status = 'todo'
		            AND (s.id IS NULL OR s.status = 'draft')
		            AND a.hospital_id IS NULL
		            AND EXISTS (
		              SELECT 1
		              FROM survey_assignments a2
		              JOIN survey_submissions s2 ON s2.assignment_id = a2.id
		              WHERE a2.campaign_id = a.campaign_id
		                AND a2.assignee_id = a.assignee_id
		                AND a2.id <> a.id
		                AND s2.status IN ('submitted', 'approved', 'rejected')
		            )),
		       members.ids, members.names
		FROM survey_campaigns c
		LEFT JOIN survey_templates t ON t.id = c.template_id
		LEFT JOIN LATERAL (
			SELECT array_agg(u.id ORDER BY u.id) AS ids,
			       array_agg(COALESCE(NULLIF(TRIM(u.name), ''), u.email) ORDER BY u.id) AS names
			FROM (
				SELECT assignee_id FROM survey_campaign_members WHERE campaign_id=c.id
				UNION
				SELECT assignee_id FROM survey_assignments WHERE campaign_id=c.id
			) m JOIN users u ON u.id=m.assignee_id
		) members ON TRUE
`

func (m *surveyModel) ListCampaigns(ctx context.Context, f SurveyCampaignFilter) ([]SurveyCampaign, int64, error) {
	limit, offset := pageBounds(f.Limit, f.Offset)
	where := []string{"1=1"}
	args := []any{}
	if f.Status != "" {
		args = append(args, f.Status)
		where = append(where, fmt.Sprintf("c.status=$%d", len(args)))
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := m.conn.QueryRow(ctx, `SELECT COUNT(*) FROM survey_campaigns c WHERE `+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, limit, offset)
	rows, err := m.conn.Query(ctx, fmt.Sprintf(campaignSelect+`
		WHERE %s
		ORDER BY c.id DESC
		LIMIT $%d OFFSET $%d`, whereSQL, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]SurveyCampaign, 0)
	for rows.Next() {
		c, err := scanCampaign(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *c)
	}
	return items, total, rows.Err()
}

func (m *surveyModel) FindCampaignById(ctx context.Context, id int64) (*SurveyCampaign, error) {
	row := m.conn.QueryRow(ctx, campaignSelect+`
		WHERE c.id=$1`, id)
	return scanCampaign(row)
}

func scanCampaign(row pgx.Row) (*SurveyCampaign, error) {
	var c SurveyCampaign
	var defaultsRaw, lockedRaw []byte
	err := row.Scan(
		&c.Id, &c.TemplateId, &c.Title, &c.Description, &c.DueAt, &c.Status, &c.CreatedBy, &c.CreatedAt, &c.UpdatedAt,
		&defaultsRaw, &lockedRaw, &c.DistributionMode,
		&c.TemplateCode, &c.TemplateTitle, &c.AssignmentCount,
		&c.ApprovedCount, &c.PendingReviewCount, &c.RejectedCount, &c.OpenSlotCount, &c.MemberIDs, &c.AssigneeNames,
	)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	c.Defaults, err = decodeStringMap(defaultsRaw)
	if err != nil {
		return nil, err
	}
	c.LockedKeys, err = decodeStringSlice(lockedRaw)
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func decodeStringSlice(raw []byte) ([]string, error) {
	out := []string{}
	if len(raw) == 0 {
		return out, nil
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func (m *surveyModel) CloseCampaign(ctx context.Context, id int64) error {
	ct, err := m.conn.Exec(ctx, `UPDATE survey_campaigns SET status='closed' WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

// DeleteCampaign hard-deletes a campaign; assignments/submissions cascade via FK.
func (m *surveyModel) DeleteCampaign(ctx context.Context, id int64) error {
	ct, err := m.conn.Exec(ctx, `DELETE FROM survey_campaigns WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

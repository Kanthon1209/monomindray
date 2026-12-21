package model

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (m *surveyModel) ListAssignmentsByCampaigns(ctx context.Context, campaignIDs []int64) ([]SurveyAssignment, error) {
	rows, err := m.conn.Query(ctx, `
		SELECT a.id, a.campaign_id, a.assignee_id, a.hospital_id, a.status, a.created_at, a.updated_at,
		       COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(h.name,''),
		       COALESCE(s.id, 0), COALESCE(s.status, ''), s.updated_at, c.distribution_mode, c.status,
		       CASE WHEN h.name IS NULL AND a.status <> 'todo' THEN s.answers END,
		       CASE WHEN h.name IS NULL AND a.status <> 'todo' THEN t.schema END
		FROM survey_assignments a
		JOIN survey_campaigns c ON c.id=a.campaign_id
		JOIN survey_templates t ON t.id=c.template_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE a.campaign_id=ANY($1::bigint[])
		ORDER BY a.id`, campaignIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]SurveyAssignment, 0)
	for rows.Next() {
		var a SurveyAssignment
		var subID int64
		var subStatus string
		var answersRaw []byte
		if err := rows.Scan(
			&a.Id, &a.CampaignId, &a.AssigneeId, &a.HospitalId, &a.Status, &a.CreatedAt, &a.UpdatedAt,
			&a.AssigneeName, &a.AssigneeEmail, &a.HospitalName, &subID, &subStatus, &a.SubmissionUpdatedAt, &a.DistributionMode, &a.CampaignStatus, &answersRaw, &a.Schema,
		); err != nil {
			return nil, err
		}
		if strings.TrimSpace(a.HospitalName) == "" && len(answersRaw) > 0 {
			if ans, err := decodeAnswers(answersRaw); err == nil {
				a.ListAnswers = ans
			}
		}
		if subID > 0 {
			a.SubmissionId = &subID
			a.SubmissionStatus = subStatus
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (m *surveyModel) ListAssignments(ctx context.Context, f SurveyAssignmentFilter) ([]SurveyAssignment, int64, error) {
	limit, offset := pageBounds(f.Limit, f.Offset)
	where := []string{"1=1"}
	args := []any{}
	if f.AssigneeId > 0 {
		args = append(args, f.AssigneeId)
		where = append(where, fmt.Sprintf("a.assignee_id=$%d", len(args)))
	}
	if f.Status != "" {
		args = append(args, f.Status)
		where = append(where, fmt.Sprintf("a.status=$%d", len(args)))
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := m.conn.QueryRow(ctx, `SELECT COUNT(*) FROM survey_assignments a WHERE `+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, limit, offset)
	rows, err := m.conn.Query(ctx, fmt.Sprintf(`
		SELECT a.id, a.campaign_id, a.assignee_id, a.hospital_id, a.status, a.created_at, a.updated_at,
		       COALESCE(c.title,''), COALESCE(c.status,''), c.distribution_mode, c.due_at,
		       COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(h.name,''),
		       COALESCE(t.id,0), COALESCE(t.code,''), COALESCE(t.title,''), COALESCE(t.schema, '{}'::jsonb),
		       s.id, COALESCE(s.status,''), COALESCE(s.answers, '{}'::jsonb)
		FROM survey_assignments a
		JOIN survey_campaigns c ON c.id = a.campaign_id
		JOIN survey_templates t ON t.id = c.template_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE %s
		ORDER BY a.id DESC
		LIMIT $%d OFFSET $%d`, whereSQL, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]SurveyAssignment, 0)
	for rows.Next() {
		var a SurveyAssignment
		var schema []byte
		var subID *int64
		var answersRaw []byte
		if err := rows.Scan(
			&a.Id, &a.CampaignId, &a.AssigneeId, &a.HospitalId, &a.Status, &a.CreatedAt, &a.UpdatedAt,
			&a.CampaignTitle, &a.CampaignStatus, &a.DistributionMode, &a.DueAt,
			&a.AssigneeName, &a.AssigneeEmail, &a.HospitalName,
			&a.TemplateId, &a.TemplateCode, &a.TemplateTitle, &schema,
			&subID, &a.SubmissionStatus, &answersRaw,
		); err != nil {
			return nil, 0, err
		}
		a.Schema = json.RawMessage(schema)
		a.SubmissionId = subID
		if strings.TrimSpace(a.HospitalName) == "" && len(answersRaw) > 0 {
			if ans, err := decodeAnswers(answersRaw); err == nil {
				a.ListAnswers = ans
			}
		}
		items = append(items, a)
	}
	return items, total, rows.Err()
}

func (m *surveyModel) FindAssignmentById(ctx context.Context, id int64) (*SurveyAssignment, error) {
	var a SurveyAssignment
	var schema []byte
	var subID *int64
	var defaultsRaw, lockedRaw []byte
	err := m.conn.QueryRow(ctx, `
		SELECT a.id, a.campaign_id, a.assignee_id, a.hospital_id, a.status, a.created_at, a.updated_at,
		       COALESCE(c.title,''), COALESCE(c.status,''), c.distribution_mode, c.due_at,
		       COALESCE(c.defaults, '{}'::jsonb), COALESCE(c.locked_keys, '[]'::jsonb),
		       COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(h.name,''),
		       COALESCE(t.id,0), COALESCE(t.code,''), COALESCE(t.title,''), COALESCE(t.schema, '{}'::jsonb),
		       s.id, COALESCE(s.status,'')
		FROM survey_assignments a
		JOIN survey_campaigns c ON c.id = a.campaign_id
		JOIN survey_templates t ON t.id = c.template_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN hospitals h ON h.id = a.hospital_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		WHERE a.id=$1`, id).Scan(
		&a.Id, &a.CampaignId, &a.AssigneeId, &a.HospitalId, &a.Status, &a.CreatedAt, &a.UpdatedAt,
		&a.CampaignTitle, &a.CampaignStatus, &a.DistributionMode, &a.DueAt,
		&defaultsRaw, &lockedRaw,
		&a.AssigneeName, &a.AssigneeEmail, &a.HospitalName,
		&a.TemplateId, &a.TemplateCode, &a.TemplateTitle, &schema,
		&subID, &a.SubmissionStatus,
	)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	a.Schema = json.RawMessage(schema)
	a.SubmissionId = subID
	a.CampaignDefaults, err = decodeStringMap(defaultsRaw)
	if err != nil {
		return nil, err
	}
	a.LockedKeys, err = decodeStringSlice(lockedRaw)
	if err != nil {
		return nil, err
	}
	return &a, nil
}

func (m *surveyModel) UpdateAssignmentStatus(ctx context.Context, id int64, status string) error {
	_, err := m.conn.Exec(ctx, `UPDATE survey_assignments SET status=$1 WHERE id=$2`, status, id)
	return err
}

func (m *surveyModel) CreateOpenAssignment(ctx context.Context, campaignID, assigneeID int64) (int64, error) {
	if campaignID <= 0 || assigneeID <= 0 {
		return 0, fmt.Errorf("invalid open assignment args")
	}
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	// Serialize the check and insert against other submissions and campaign closure.
	var active bool
	err = tx.QueryRow(ctx, `
		SELECT status='active' AND distribution_mode='collector_open'
		FROM survey_campaigns WHERE id=$1 FOR UPDATE`, campaignID).Scan(&active)
	if err != nil || !active {
		return 0, err
	}
	assignmentID, err := ensureBlankAssignment(ctx, tx, campaignID, assigneeID)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return assignmentID, nil
}

// Caller holds the active campaign row lock.
func ensureBlankAssignment(ctx context.Context, tx pgx.Tx, campaignID, assigneeID int64) (int64, error) {
	var assignmentID int64
	err := tx.QueryRow(ctx, `
		SELECT id FROM survey_assignments
		WHERE campaign_id=$1 AND assignee_id=$2 AND hospital_id IS NULL AND status='todo'
		ORDER BY id DESC LIMIT 1`, campaignID, assigneeID).Scan(&assignmentID)
	if err == nil {
		return assignmentID, nil
	}
	if err != pgx.ErrNoRows {
		return 0, err
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO survey_assignments (campaign_id, assignee_id, hospital_id, status)
		VALUES ($1,$2,NULL,'todo')
		RETURNING id`, campaignID, assigneeID).Scan(&assignmentID)
	if err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO survey_submissions (assignment_id, hospital_id, answers, status, collected_by)
		VALUES ($1, NULL, '{}'::jsonb, 'draft', $2)
		ON CONFLICT (assignment_id) DO NOTHING`,
		assignmentID, assigneeID,
	); err != nil {
		return 0, err
	}
	return assignmentID, nil
}

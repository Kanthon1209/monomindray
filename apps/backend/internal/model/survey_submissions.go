package model

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (m *surveyModel) FindSubmissionByAssignment(ctx context.Context, assignmentID int64) (*SurveySubmission, error) {
	return m.scanSubmission(m.conn.QueryRow(ctx, `
		SELECT s.id, s.assignment_id, s.hospital_id, s.answers, s.status, s.collected_by, s.submitted_at,
		       s.reviewed_by, s.reviewed_at, s.review_note, s.created_at, s.updated_at,
		       COALESCE(c.title,''), COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(cu.name,''),
		       COALESCE(h.name,'')
		FROM survey_submissions s
		JOIN survey_assignments a ON a.id = s.assignment_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN users cu ON cu.id = s.collected_by
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE s.assignment_id=$1`, assignmentID))
}

func (m *surveyModel) FindSubmissionById(ctx context.Context, id int64) (*SurveySubmission, error) {
	return m.scanSubmission(m.conn.QueryRow(ctx, `
		SELECT s.id, s.assignment_id, s.hospital_id, s.answers, s.status, s.collected_by, s.submitted_at,
		       s.reviewed_by, s.reviewed_at, s.review_note, s.created_at, s.updated_at,
		       COALESCE(c.title,''), COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(cu.name,''),
		       COALESCE(h.name,'')
		FROM survey_submissions s
		JOIN survey_assignments a ON a.id = s.assignment_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN users cu ON cu.id = s.collected_by
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE s.id=$1`, id))
}

func (m *surveyModel) scanSubmission(row pgx.Row) (*SurveySubmission, error) {
	var s SurveySubmission
	var answersRaw []byte
	err := row.Scan(
		&s.Id, &s.AssignmentId, &s.HospitalId, &answersRaw, &s.Status, &s.CollectedBy, &s.SubmittedAt,
		&s.ReviewedBy, &s.ReviewedAt, &s.ReviewNote, &s.CreatedAt, &s.UpdatedAt,
		&s.CampaignTitle, &s.AssigneeName, &s.AssigneeEmail, &s.CollectorName, &s.HospitalName,
	)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	answers, err := decodeAnswers(answersRaw)
	if err != nil {
		return nil, err
	}
	s.Answers = answers
	if strings.TrimSpace(s.HospitalName) == "" {
		s.HospitalName = extractHospitalNameFromAnswerMap(answers)
	}
	return &s, nil
}

func extractHospitalNameFromAnswerMap(answers map[string]any) string {
	if len(answers) == 0 {
		return ""
	}
	for _, k := range []string{"name", "hospitalName", "hospital_name", "customerName", "customer_name"} {
		if v, ok := answers[k]; ok {
			if s := anyToTrimmedString(v); s != "" {
				return s
			}
		}
	}
	return ""
}

var ErrAssignmentChanged = errors.New("assignment changed")

func lockCollectorAssignment(ctx context.Context, tx pgx.Tx, id, collectorID int64) error {
	var owner int64
	err := tx.QueryRow(ctx, `SELECT a.assignee_id FROM survey_assignments a
        JOIN survey_campaigns c ON c.id=a.campaign_id
        WHERE a.id=$1 AND a.status IN ('todo','in_progress','rejected') AND c.status='active'
        FOR UPDATE OF a`, id).Scan(&owner)
	if err == pgx.ErrNoRows || (err == nil && owner != collectorID) {
		return ErrAssignmentChanged
	}
	return err
}

func (m *surveyModel) UpsertDraft(ctx context.Context, assignmentID, collectorID int64, answers map[string]any, hospitalID *int64) (*SurveySubmission, error) {
	if hospitalID != nil && *hospitalID <= 0 {
		hospitalID = nil
	}
	raw, err := json.Marshal(answers)
	if err != nil {
		return nil, err
	}
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if err := lockCollectorAssignment(ctx, tx, assignmentID, collectorID); err != nil {
		return nil, err
	}

	var id int64
	err = tx.QueryRow(ctx, `
		INSERT INTO survey_submissions (assignment_id, hospital_id, answers, status, collected_by)
		VALUES ($1,$2,$3::jsonb,'draft',$4)
		ON CONFLICT (assignment_id) DO UPDATE SET
			hospital_id = EXCLUDED.hospital_id,
			answers = EXCLUDED.answers,
			status = CASE
				WHEN survey_submissions.status IN ('submitted','approved') THEN survey_submissions.status
				ELSE 'draft'
			END,
			collected_by = EXCLUDED.collected_by,
			updated_at = NOW()
		WHERE survey_submissions.status IN ('draft','rejected')
		RETURNING id`, assignmentID, hospitalID, raw, collectorID).Scan(&id)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, fmt.Errorf("submission locked")
		}
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE survey_assignments SET status='in_progress'
		WHERE id=$1 AND status IN ('todo','in_progress')`, assignmentID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return m.FindSubmissionById(ctx, id)
}

func (m *surveyModel) Submit(ctx context.Context, assignmentID, collectorID int64, answers map[string]any, hospitalID *int64) (*SurveySubmission, error) {
	if hospitalID != nil && *hospitalID <= 0 {
		hospitalID = nil
	}
	raw, err := json.Marshal(answers)
	if err != nil {
		return nil, err
	}
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if err := lockCollectorAssignment(ctx, tx, assignmentID, collectorID); err != nil {
		return nil, err
	}

	var id int64
	err = tx.QueryRow(ctx, `
		INSERT INTO survey_submissions (assignment_id, hospital_id, answers, status, collected_by, submitted_at)
		VALUES ($1,$2,$3::jsonb,'submitted',$4,NOW())
		ON CONFLICT (assignment_id) DO UPDATE SET
			hospital_id = EXCLUDED.hospital_id,
			answers = EXCLUDED.answers,
			status = 'submitted',
			collected_by = EXCLUDED.collected_by,
			submitted_at = NOW(),
			reviewed_by = NULL,
			reviewed_at = NULL,
			review_note = '',
			updated_at = NOW()
		WHERE survey_submissions.status IN ('draft','rejected')
		RETURNING id`, assignmentID, hospitalID, raw, collectorID).Scan(&id)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, fmt.Errorf("submission locked")
		}
		return nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE survey_assignments SET status='submitted' WHERE id=$1`, assignmentID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return m.FindSubmissionById(ctx, id)
}

func (m *surveyModel) ListSubmissions(ctx context.Context, f SurveySubmissionFilter) ([]SurveySubmission, int64, error) {
	limit, offset := pageBounds(f.Limit, f.Offset)
	where := []string{"1=1"}
	args := []any{}
	if f.Status != "" {
		args = append(args, f.Status)
		where = append(where, fmt.Sprintf("s.status=$%d", len(args)))
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := m.conn.QueryRow(ctx, `SELECT COUNT(*) FROM survey_submissions s WHERE `+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, limit, offset)
	rows, err := m.conn.Query(ctx, fmt.Sprintf(`
		SELECT s.id, s.assignment_id, s.hospital_id, s.answers, s.status, s.collected_by, s.submitted_at,
		       s.reviewed_by, s.reviewed_at, s.review_note, s.created_at, s.updated_at,
		       COALESCE(c.title,''), COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(cu.name,''),
		       COALESCE(t.schema, '{}'::jsonb), COALESCE(h.name,'')
		FROM survey_submissions s
		JOIN survey_assignments a ON a.id = s.assignment_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN survey_templates t ON t.id = c.template_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN users cu ON cu.id = s.collected_by
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE %s
		ORDER BY s.submitted_at DESC NULLS LAST, s.id DESC
		LIMIT $%d OFFSET $%d`, whereSQL, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]SurveySubmission, 0)
	for rows.Next() {
		var s SurveySubmission
		var answersRaw []byte
		var schemaRaw []byte
		if err := rows.Scan(
			&s.Id, &s.AssignmentId, &s.HospitalId, &answersRaw, &s.Status, &s.CollectedBy, &s.SubmittedAt,
			&s.ReviewedBy, &s.ReviewedAt, &s.ReviewNote, &s.CreatedAt, &s.UpdatedAt,
			&s.CampaignTitle, &s.AssigneeName, &s.AssigneeEmail, &s.CollectorName, &schemaRaw, &s.HospitalName,
		); err != nil {
			return nil, 0, err
		}
		answers, err := decodeAnswers(answersRaw)
		if err != nil {
			return nil, 0, err
		}
		s.Answers = answers
		s.Schema = json.RawMessage(schemaRaw)
		if strings.TrimSpace(s.HospitalName) == "" {
			s.HospitalName = extractHospitalNameFromAnswerMap(answers)
		}
		items = append(items, s)
	}
	return items, total, rows.Err()
}

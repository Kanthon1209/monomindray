package model

import (
	"context"
	"encoding/json"
	"time"

	"github.com/jackc/pgx/v5"
)

func (m *surveyModel) ReviewSubmission(ctx context.Context, id, reviewerID int64, status, note string) error {
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var assignmentID int64
	err = tx.QueryRow(ctx, `
		UPDATE survey_submissions
		SET status=$1, reviewed_by=$2, reviewed_at=NOW(), review_note=$3, updated_at=NOW()
		WHERE id=$4 AND status='submitted'
		RETURNING assignment_id`, status, reviewerID, note, id).Scan(&assignmentID)
	if err != nil {
		return err
	}

	if status == "rejected" {
		// Keep submission + assignment as rejected so collector UI shows「驳回」.
		// Draft/save and resubmit still accept status='rejected' (see UpsertDraft/Submit).
		if _, err := tx.Exec(ctx, `
			UPDATE survey_assignments SET status='rejected' WHERE id=$1`, assignmentID); err != nil {
			return err
		}
	}

	if status == "approved" {
		// Keep survey_submissions (status, reviewed_by/at/note, answers). Never DELETE the
		// assignment here — survey_submissions.assignment_id is ON DELETE CASCADE.
		if _, err := tx.Exec(ctx, `
			UPDATE survey_assignments SET status='approved', updated_at=NOW() WHERE id=$1`, assignmentID); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

// UpdateSubmittedAnswersSQL is the pending-row answers update (keep in sync with UpdateSubmittedAnswers).
// original_answers = COALESCE(original_answers, answers) uses the OLD answers value
// because PostgreSQL evaluates SET expressions against the pre-update row.
const UpdateSubmittedAnswersSQL = `
		UPDATE survey_submissions
		SET answers = $2::jsonb,
		    original_answers = COALESCE(original_answers, answers),
		    updated_at = NOW()
		WHERE id = $1 AND status = 'submitted'`

func (m *surveyModel) UpdateSubmittedAnswers(ctx context.Context, id int64, answers map[string]any) error {
	raw, err := json.Marshal(answers)
	if err != nil {
		return err
	}
	tag, err := m.conn.Exec(ctx, UpdateSubmittedAnswersSQL, id, raw)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (m *surveyModel) SetSubmissionHospital(ctx context.Context, submissionID, hospitalID int64) error {
	_, err := m.conn.Exec(ctx, `
		UPDATE survey_submissions SET hospital_id=$1, updated_at=NOW() WHERE id=$2`, hospitalID, submissionID)
	return err
}

func (m *surveyModel) SetApprovalSnapshot(ctx context.Context, id int64, snapshot json.RawMessage) error {
	if len(snapshot) == 0 {
		snapshot = json.RawMessage("null")
	}
	_, err := m.conn.Exec(ctx, `
		UPDATE survey_submissions SET approval_snapshot=$2::jsonb, updated_at=NOW() WHERE id=$1`, id, snapshot)
	return err
}

func (m *surveyModel) FindApprovalSnapshot(ctx context.Context, id int64) (json.RawMessage, error) {
	var raw []byte
	err := m.conn.QueryRow(ctx, `SELECT approval_snapshot FROM survey_submissions WHERE id=$1`, id).Scan(&raw)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	return json.RawMessage(raw), nil
}

// UnapproveSubmissionSQL is the approved → submitted reopen (keep in sync with UnapproveSubmission).
const UnapproveSubmissionSQL = `
		UPDATE survey_submissions
		SET status = 'submitted',
		    answers = COALESCE(original_answers, answers),
		    original_answers = NULL,
		    approval_snapshot = NULL,
		    reviewed_by = NULL,
		    reviewed_at = NULL,
		    review_note = '',
		    hospital_id = $2,
		    updated_at = NOW()
		WHERE id = $1 AND status = 'approved'`

const UnapproveAssignmentSQL = `
		UPDATE survey_assignments SET status='submitted', updated_at=NOW() WHERE id=$1`

func (m *surveyModel) UnapproveSubmission(ctx context.Context, id, reviewerID int64, hospitalID *int64) error {
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var assignmentID int64
	err = tx.QueryRow(ctx, UnapproveSubmissionSQL+`
		RETURNING assignment_id`, id, hospitalID).Scan(&assignmentID)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, UnapproveAssignmentSQL, assignmentID); err != nil {
		return err
	}
	// Reopening clears reviewed_by. Record the administrator performing the
	// reversal, who may be different from the original reviewer.
	if _, err := tx.Exec(ctx, `INSERT INTO survey_review_events (submission_id, reviewer_id, action)
		VALUES ($1, $2, 'unapproved')`, id, reviewerID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (m *surveyModel) CountLaterApprovedOnHospital(ctx context.Context, hospitalID, excludeID int64, after *time.Time) (int64, error) {
	if hospitalID <= 0 {
		return 0, nil
	}
	var n int64
	err := m.conn.QueryRow(ctx, `
		SELECT COUNT(*) FROM survey_submissions
		WHERE hospital_id=$1 AND id<>$2 AND status='approved'
		  AND ($3::timestamptz IS NULL OR reviewed_at > $3)`,
		hospitalID, excludeID, after).Scan(&n)
	return n, err
}

func (m *surveyModel) CountSubmissionsByHospital(ctx context.Context, hospitalID, excludeID int64) (int64, error) {
	if hospitalID <= 0 {
		return 0, nil
	}
	var n int64
	err := m.conn.QueryRow(ctx, `
		SELECT COUNT(*) FROM survey_submissions WHERE hospital_id=$1 AND id<>$2`,
		hospitalID, excludeID).Scan(&n)
	return n, err
}

func (m *surveyModel) CountAssignmentsByHospital(ctx context.Context, hospitalID int64) (int64, error) {
	if hospitalID <= 0 {
		return 0, nil
	}
	var n int64
	err := m.conn.QueryRow(ctx, `SELECT COUNT(*) FROM survey_assignments WHERE hospital_id=$1`, hospitalID).Scan(&n)
	return n, err
}

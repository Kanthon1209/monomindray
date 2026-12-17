package model

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

var (
	ErrSubmissionBusy         = errors.New("submission is being processed")
	ErrSubmissionNotDeletable = errors.New("submission is not deletable")
)

// Approval spans several writes on separate connections. Use the same
// transaction-scoped lock for its full duration and for collector deletion.
func (m *surveyModel) lockSubmission(ctx context.Context, id int64) (pgx.Tx, error) {
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return nil, err
	}
	var locked bool
	err = tx.QueryRow(ctx, "SELECT pg_try_advisory_xact_lock($1)", id).Scan(&locked)
	if err != nil || !locked {
		tx.Rollback(ctx)
		if err != nil {
			return nil, err
		}
		return nil, ErrSubmissionBusy
	}
	return tx, nil
}

func (m *surveyModel) LockSubmissionApproval(ctx context.Context, id int64) (func(), error) {
	tx, err := m.lockSubmission(ctx, id)
	if err != nil {
		return nil, err
	}
	return func() { tx.Rollback(context.WithoutCancel(ctx)) }, nil
}

func (m *surveyModel) DeleteOpenSubmission(ctx context.Context, id, ownerID int64) error {
	tx, err := m.lockSubmission(ctx, id)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var assignmentID, campaignID int64
	err = tx.QueryRow(ctx, `
		SELECT a.id, c.id FROM survey_submissions s
		JOIN survey_assignments a ON a.id=s.assignment_id
		JOIN survey_campaigns c ON c.id=a.campaign_id
		WHERE s.id=$1 AND a.assignee_id=$2 AND s.collected_by=$2
		  AND c.status='active' AND c.distribution_mode='collector_open'
		  AND a.hospital_id IS NULL AND a.status IN ('in_progress','submitted','rejected')
		  AND s.status IN ('draft','submitted','rejected')
		FOR UPDATE OF s, a, c`, id, ownerID).Scan(&assignmentID, &campaignID)
	if err == pgx.ErrNoRows {
		return ErrSubmissionNotDeletable
	}
	if err != nil {
		return err
	}
	// Cascade deletes only this answer. Keep an entry point even after the last draft.
	if _, err := tx.Exec(ctx, "DELETE FROM survey_assignments WHERE id=$1", assignmentID); err != nil {
		return err
	}
	var hasDraft bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM survey_assignments
		WHERE campaign_id=$1 AND assignee_id=$2 AND status='in_progress')`,
		campaignID, ownerID).Scan(&hasDraft); err != nil {
		return err
	}
	if !hasDraft {
		if _, err := ensureBlankAssignment(ctx, tx, campaignID, ownerID); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

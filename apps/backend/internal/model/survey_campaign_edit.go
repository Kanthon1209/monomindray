package model

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

var (
	ErrCampaignChanged   = errors.New("campaign changed")
	ErrAssignmentStarted = errors.New("assignment no longer editable")
	ErrCampaignEmpty     = errors.New("campaign must have at least one customer")
)

type CampaignEdits struct {
	AnswerDeletions []SurveyAnswerDeletion
	Additions       []SurveyAssignmentSpec
	Transfers       map[int64]int64 // assignment ID to new collector
	Removals        []int64
}

func (m *surveyModel) UpdateCampaign(ctx context.Context, c *SurveyCampaign, edits CampaignEdits) error {
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// The campaign trigger advances updated_at even when only allocations change.
	tag, err := tx.Exec(ctx, `UPDATE survey_campaigns SET title=$2
        WHERE id=$1 AND updated_at=$3 AND status='active' AND distribution_mode='hospital'`,
		c.Id, c.Title, c.UpdatedAt)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return ErrCampaignChanged
	}
	if len(edits.Transfers)+len(edits.Removals)+len(edits.Additions)+len(edits.AnswerDeletions) == 0 {
		return tx.Commit(ctx)
	}
	// A removed hospital cannot be re-added in this request to bypass transfer safeguards.
	if err := checkNewHospitals(ctx, tx, c.Id, edits.Additions); err != nil {
		return err
	}
	for assignmentID, collectorID := range edits.Transfers {
		if err := lockPendingAssignment(ctx, tx, c.Id, assignmentID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE survey_assignments SET assignee_id=$2 WHERE id=$1`, assignmentID, collectorID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE survey_submissions SET collected_by=$2 WHERE assignment_id=$1`, assignmentID, collectorID); err != nil {
			return err
		}
	}
	for _, assignmentID := range edits.Removals {
		if err := lockPendingAssignment(ctx, tx, c.Id, assignmentID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM survey_assignments WHERE id=$1`, assignmentID); err != nil {
			return err
		}
	}
	for _, item := range edits.AnswerDeletions {
		if err := deleteCampaignAnswer(ctx, tx, c.Id, item); err != nil {
			return err
		}
	}
	if err := insertCampaignAssignments(ctx, tx, c.Id, c, edits.Additions); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM survey_campaign_members m WHERE campaign_id=$1 AND NOT EXISTS (
        SELECT 1 FROM survey_assignments a WHERE a.campaign_id=m.campaign_id AND a.assignee_id=m.assignee_id)`, c.Id); err != nil {
		return err
	}
	var hasCustomers bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM survey_assignments
        WHERE campaign_id=$1 AND hospital_id IS NOT NULL)`, c.Id).Scan(&hasCustomers); err != nil {
		return err
	}
	if !hasCustomers {
		return ErrCampaignEmpty
	}
	return tx.Commit(ctx)
}

// Saving a draft changes todo to in_progress in the same transaction. A seeded
// draft alone is not evidence of collector input. Lock in the same order as fill.
func lockPendingAssignment(ctx context.Context, tx pgx.Tx, campaignID, id int64) error {
	var pending bool
	err := tx.QueryRow(ctx, `SELECT status='todo' FROM survey_assignments
        WHERE campaign_id=$1 AND id=$2 AND hospital_id IS NOT NULL FOR UPDATE`, campaignID, id).Scan(&pending)
	if err == pgx.ErrNoRows || (err == nil && !pending) {
		return ErrAssignmentStarted
	}
	if err != nil {
		return err
	}
	err = tx.QueryRow(ctx, `SELECT status='draft' AND submitted_at IS NULL AND reviewed_at IS NULL
        FROM survey_submissions WHERE assignment_id=$1 FOR UPDATE`, id).Scan(&pending)
	if err == pgx.ErrNoRows {
		return nil
	}
	if err == nil && !pending {
		return ErrAssignmentStarted
	}
	return err
}

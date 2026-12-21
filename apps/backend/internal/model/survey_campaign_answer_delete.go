package model

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

var ErrAnswerChanged = errors.New("campaign answer changed or not deletable")

type SurveyAnswerDeletion struct {
	AssignmentID int64
	Revision     string
}

// An assignment stays rejected when the collector saves a new draft after review.
// Only expose a revision for answers eligible for explicit deletion.
func (a SurveyAssignment) DeletionRevision() string {
	if a.DistributionMode != "hospital" || a.CampaignStatus != "active" || a.HospitalId == nil ||
		a.SubmissionId == nil || a.SubmissionUpdatedAt == nil {
		return ""
	}
	draft := a.SubmissionStatus == "draft" && (a.Status == "in_progress" || a.Status == "rejected")
	rejected := a.SubmissionStatus == "rejected" && a.Status == "rejected"
	if !draft && !rejected {
		return ""
	}
	return fmt.Sprintf("%d/%d/%s/%s", *a.SubmissionId, a.SubmissionUpdatedAt.UnixMicro(), a.Status, a.SubmissionStatus)
}

func deleteCampaignAnswer(ctx context.Context, tx pgx.Tx, campaignID int64, item SurveyAnswerDeletion) error {
	// The campaign is already locked by UpdateCampaign. Lock the assignment before
	// reading the submission, matching the order used by saving and submitting.
	a := SurveyAssignment{DistributionMode: "hospital", CampaignStatus: "active"}
	err := tx.QueryRow(ctx, `SELECT status,hospital_id FROM survey_assignments
        WHERE id=$1 AND campaign_id=$2 AND status IN ('in_progress','rejected') FOR UPDATE`,
		item.AssignmentID, campaignID).Scan(&a.Status, &a.HospitalId)
	if err == pgx.ErrNoRows {
		return ErrAnswerChanged
	}
	if err != nil {
		return err
	}
	err = tx.QueryRow(ctx, `SELECT id,status,updated_at FROM survey_submissions
        WHERE assignment_id=$1 FOR UPDATE`, item.AssignmentID).Scan(&a.SubmissionId, &a.SubmissionStatus, &a.SubmissionUpdatedAt)
	if err == pgx.ErrNoRows {
		return ErrAnswerChanged
	}
	if err != nil {
		return err
	}
	if item.Revision == "" || item.Revision != a.DeletionRevision() {
		return ErrAnswerChanged
	}
	// Only the matching answer cascades. The customer profile is independent.
	_, err = tx.Exec(ctx, `DELETE FROM survey_assignments WHERE id=$1 AND campaign_id=$2`, item.AssignmentID, campaignID)
	return err
}

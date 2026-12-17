package logic

import (
	"testing"

	"mindray/internal/model"
)

func TestCampaignWithRejectedAnswersIsNotApproved(t *testing.T) {
	c := &model.SurveyCampaign{Status: "active", AssignmentCount: 4, OpenSlotCount: 1, ApprovedCount: 2, RejectedCount: 1}
	if got := campaignProgressStatus(c); got != "rejected" {
		t.Errorf("mixed results: got %q", got)
	}
	c.RejectedCount, c.PendingReviewCount = 0, 1
	if got := campaignProgressStatus(c); got != "pending_review" {
		t.Errorf("resubmitted: got %q", got)
	}
	c.PendingReviewCount, c.ApprovedCount = 0, 3
	if got := campaignProgressStatus(c); got != "approved" {
		t.Errorf("only a reusable slot remains: got %q", got)
	}
}

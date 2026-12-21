package model

import (
	"testing"
	"time"
)

func TestCampaignAnswerDeletionRevision(t *testing.T) {
	id, hospital := int64(12), int64(2)
	updated := time.Unix(10, 0)
	a := SurveyAssignment{DistributionMode: "hospital", CampaignStatus: "active", HospitalId: &hospital, SubmissionId: &id, SubmissionUpdatedAt: &updated}
	for _, test := range []struct {
		assignment, submission string
		allowed                bool
	}{
		{"todo", "draft", false}, {"in_progress", "draft", true}, {"rejected", "rejected", true}, {"rejected", "draft", true},
		{"submitted", "submitted", false}, {"approved", "approved", false}, {"cancelled", "draft", false},
		{"in_progress", "submitted", false}, {"rejected", "approved", false},
	} {
		a.Status, a.SubmissionStatus = test.assignment, test.submission
		if (a.DeletionRevision() != "") != test.allowed {
			t.Errorf("unexpected deletion eligibility for %s/%s", a.Status, a.SubmissionStatus)
		}
	}
	a.Status, a.SubmissionStatus = "in_progress", "draft"
	before := a.DeletionRevision()
	updated = updated.Add(time.Microsecond)
	if before == a.DeletionRevision() {
		t.Error("stale confirmation remains valid")
	}
	a.CampaignStatus = "closed"
	if a.DeletionRevision() != "" {
		t.Error("closed campaign")
	}
	a.CampaignStatus, a.DistributionMode = "active", "collector_open"
	if a.DeletionRevision() != "" {
		t.Error("free campaign")
	}
}

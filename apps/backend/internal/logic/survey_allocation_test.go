package logic

import (
	"testing"

	"mindray/internal/model"
	"mindray/internal/types"
)

func TestValidateCampaignAllocations(t *testing.T) {
	type allocation = types.SurveyCampaignAllocation
	for _, test := range []struct {
		name   string
		groups []allocation
		valid  bool
	}{
		{"empty", nil, false},
		{"members before clients", []allocation{{AssigneeId: 1}, {AssigneeId: 2}}, false},
		{"one unassigned", []allocation{{AssigneeId: 1, HospitalIds: []int64{5}}, {AssigneeId: 2}}, false},
		{"multiple owners", []allocation{{AssigneeId: 1, HospitalIds: []int64{5, 6}}, {AssigneeId: 2, HospitalIds: []int64{7}}}, true},
		{"duplicate hospital across members", []allocation{{AssigneeId: 1, HospitalIds: []int64{5}}, {AssigneeId: 2, HospitalIds: []int64{5}}}, false},
		{"duplicate hospital", []allocation{{AssigneeId: 1, HospitalIds: []int64{5, 5}}}, false},
		{"duplicate owner", []allocation{{AssigneeId: 1, HospitalIds: []int64{5}}, {AssigneeId: 1, HospitalIds: []int64{6}}}, false},
		{"invalid owner", []allocation{{AssigneeId: 0}}, false},
		{"invalid client", []allocation{{AssigneeId: 1, HospitalIds: []int64{-1}}}, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			if err := validateAllocations(test.groups); (err == nil) != test.valid {
				t.Fatalf("unexpected validation result: %v", err)
			}
		})
	}
}

func TestContinueCollection(t *testing.T) {
	for _, tc := range []struct {
		mode, campaign, status string
		want                   bool
	}{
		{"collector_single", "active", "todo", false},
		{"collector_single", "active", "in_progress", false},
		{"collector_open", "active", "todo", true},
		{"collector_open", "active", "in_progress", true},
		{"collector_open", "active", "rejected", false},
		{"collector_open", "closed", "todo", false},
		{"hospital", "active", "todo", false},
	} {
		a := &model.SurveyAssignment{DistributionMode: tc.mode, CampaignStatus: tc.campaign, Status: tc.status}
		if shouldContinueCollection(a) != tc.want {
			t.Errorf("unexpected continuation for %s %s %s", tc.mode, tc.campaign, tc.status)
		}
	}
}

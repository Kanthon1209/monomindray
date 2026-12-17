package logic

import (
	"testing"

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
		{"members before clients", []allocation{{AssigneeId: 1}, {AssigneeId: 2}}, true},
		{"multiple owners", []allocation{{AssigneeId: 1, HospitalIds: []int64{5, 6}}, {AssigneeId: 2, HospitalIds: []int64{7}}}, true},
		{"duplicate hospital across members", []allocation{{AssigneeId: 1, HospitalIds: []int64{5}}, {AssigneeId: 2, HospitalIds: []int64{5}}}, false},
		{"duplicate hospital", []allocation{{AssigneeId: 1, HospitalIds: []int64{5, 5}}}, false},
		{"duplicate owner", []allocation{{AssigneeId: 1}, {AssigneeId: 1}}, false},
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

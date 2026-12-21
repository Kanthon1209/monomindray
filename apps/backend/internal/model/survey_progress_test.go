package model

import (
	"reflect"
	"testing"
)

func TestProgressGoalsAndReviews(t *testing.T) {
	for _, tc := range []struct {
		name, mode                              string
		states                                  []string
		goals, met, pending, approved, rejected int
		labels                                  []string
	}{
		{"assigned customers", "hospital", []string{"todo", "in_progress", "submitted", "approved", "rejected"}, 5, 2, 1, 1, 1, []string{"未填写", "草稿", "待审核", "已通过", "待重提"}},
		{"single unselected", "collector_single", []string{"todo"}, 1, 0, 0, 0, 0, []string{"未填写"}},
		{"single submitted", "collector_single", []string{"submitted"}, 1, 1, 1, 0, 0, []string{"待审核"}},
		{"open unused", "collector_open", []string{"todo", "todo"}, 1, 0, 0, 0, 0, []string{"未填写"}},
		{"open drafts", "collector_open", []string{"todo", "in_progress"}, 1, 0, 0, 0, 0, []string{"草稿"}},
		{"open repeat", "collector_open", []string{"todo", "approved", "approved", "submitted", "in_progress", "rejected"}, 1, 1, 1, 2, 1, []string{"已通过", "已通过", "待审核", "草稿", "待重提"}},
		{"open rejected only", "collector_open", []string{"rejected", "todo"}, 1, 0, 0, 0, 1, []string{"待重提"}},
		{"saved after rejection", "hospital", []string{"edited"}, 1, 0, 0, 0, 1, []string{"待重提"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var rows []collectorProgressRow
			for _, s := range tc.states {
				row := collectorProgressRow{UserID: 1, CampaignID: 2, DistributionMode: tc.mode, AssignmentStatus: s, SubStatus: s}
				if s == "todo" || s == "in_progress" {
					row.SubStatus = "draft"
				}
				if s == "edited" {
					row.AssignmentStatus = "rejected"
					row.SubStatus = "draft"
				}
				rows = append(rows, row)
			}
			people, records := summarizeProgress(rows, true)
			list, none := summarizeProgress(rows, false)
			if !reflect.DeepEqual(people, list) || len(none) > 0 || len(people) != 1 {
				t.Fatal("summary differs")
			}
			p := people[0]
			if p.AssignedCount != tc.goals || p.SubmittedCount != tc.met || p.InProgressCount != tc.goals-tc.met ||
				p.PendingReviewCount != tc.pending || p.ApprovedCount != tc.approved || p.RejectedCount != tc.rejected {
				t.Fatalf("unexpected counts %+v", p)
			}
			var labels []string
			for _, r := range records {
				labels = append(labels, r.Progress)
			}
			if !reflect.DeepEqual(labels, tc.labels) {
				t.Fatalf("labels %v", labels)
			}
		})
	}
}

func TestProgressSeparatesSameNamesAndCampaigns(t *testing.T) {
	people, _ := summarizeProgress([]collectorProgressRow{
		{Name: "same", UserID: 1, CampaignID: 8, DistributionMode: "collector_open", SubStatus: "approved"},
		{Name: "same", UserID: 1, CampaignID: 7, DistributionMode: "hospital", AssignmentStatus: "todo"},
		{Name: "same", UserID: 2, CampaignID: 7, DistributionMode: "hospital", SubStatus: "submitted"},
	}, true)
	if len(people) != 2 || len(people[0].Campaigns) != 2 || people[0].InProgressCount != 1 || people[1].InProgressCount != 0 {
		t.Fatal("incorrect grouping")
	}
}

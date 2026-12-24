package model

import (
	"context"
	"time"
)

// CollectorProgress is one collector's campaign-collection totals and per-campaign breakdown.
type CollectorProgress struct {
	UserId             int64
	Name               string
	Email              string
	AssignedCount      int
	SubmittedCount     int
	PendingReviewCount int
	ApprovedCount      int
	RejectedCount      int
	InProgressCount    int
	OpenSlotCount      int
	Campaigns          []CollectorProgressCampaign
}

type CollectorProgressCampaign struct {
	CreatedAt          time.Time
	DistributionMode   string
	CampaignId         int64
	CampaignTitle      string
	CampaignStatus     string
	AssignedCount      int
	SubmittedCount     int
	PendingReviewCount int
	ApprovedCount      int
	RejectedCount      int
	InProgressCount    int
	OpenSlotCount      int
}

type collectorProgressRow struct {
	UserID                  int64
	Name                    string
	Email                   string
	CreatedAt               time.Time
	DistributionMode        string
	CampaignID              int64
	CampaignTitle           string
	CampaignStatus          string
	AssignmentID            int64
	AssignmentStatus        string
	TemplateTitle           string
	HospitalName            string
	SubmittedAt, ReviewedAt *time.Time
	Schema, Answers         []byte
	SubStatus               string
	AddedDeviceCount        *int
}

type CollectorProgressDetail struct {
	Schema, Answers  []byte
	AddedDeviceCount *int
	AssignmentId     int64
	UserId           int64
	Name             string
	Email            string
	CampaignId       int64
	CampaignTitle    string
	TemplateTitle    string
	HospitalName     string
	Progress         string
	SubmittedAt      *time.Time
	ReviewStatus     string
	ReviewedAt       *time.Time
}

func (m *surveyModel) ListCollectorProgress(ctx context.Context) ([]CollectorProgress, error) {
	items, _, err := m.collectorProgress(ctx, false)
	return items, err
}

func (m *surveyModel) ListCollectorProgressExport(ctx context.Context) ([]CollectorProgress, []CollectorProgressDetail, error) {
	return m.collectorProgress(ctx, true)
}

func (m *surveyModel) collectorProgress(ctx context.Context, details bool) ([]CollectorProgress, []CollectorProgressDetail, error) {
	rows, err := m.conn.Query(ctx, `
        SELECT u.id, COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知'),
               COALESCE(u.email, ''), c.id, c.title, c.status, c.distribution_mode, c.created_at,
               a.id, a.status, COALESCE(s.status, ''), COALESCE(t.title, ''),
               COALESCE(TRIM(h.name), ''), s.submitted_at, s.reviewed_at, da.added_count,
               CASE WHEN $1 AND h.id IS NULL AND a.status <> 'todo' THEN t.schema END,
               CASE WHEN $1 AND h.id IS NULL AND a.status <> 'todo' THEN s.answers END
        FROM survey_assignments a
        JOIN users u ON u.id = a.assignee_id
        JOIN survey_campaigns c ON c.id = a.campaign_id
        LEFT JOIN survey_templates t ON t.id = c.template_id
        LEFT JOIN survey_submissions s ON s.assignment_id = a.id
        LEFT JOIN survey_device_additions da ON $1 AND da.submission_id = s.id
        LEFT JOIN hospitals h ON h.id = COALESCE(a.hospital_id, s.hospital_id)
        WHERE a.status <> 'cancelled' AND c.status <> 'draft'
        ORDER BY 2, u.id, c.id DESC, a.id DESC`, details)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	var raw []collectorProgressRow
	for rows.Next() {
		var r collectorProgressRow
		if err := rows.Scan(&r.UserID, &r.Name, &r.Email, &r.CampaignID, &r.CampaignTitle, &r.CampaignStatus,
			&r.DistributionMode, &r.CreatedAt, &r.AssignmentID, &r.AssignmentStatus, &r.SubStatus, &r.TemplateTitle,
			&r.HospitalName, &r.SubmittedAt, &r.ReviewedAt, &r.AddedDeviceCount, &r.Schema, &r.Answers); err != nil {
			return nil, nil, err
		}
		raw = append(raw, r)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}
	items, records := summarizeProgress(raw, details)
	return items, records, nil
}

// Rows are contiguous by collector and campaign. Both endpoints use the same
// grouping so repeated free submissions never increase the requested workload.
func summarizeProgress(rows []collectorProgressRow, details bool) ([]CollectorProgress, []CollectorProgressDetail) {
	var people []CollectorProgress
	var records []CollectorProgressDetail
	for len(rows) > 0 {
		r := rows[0]
		end := 1
		for end < len(rows) && rows[end].UserID == r.UserID && rows[end].CampaignID == r.CampaignID {
			end++
		}
		group := rows[:end]
		rows = rows[end:]
		if len(people) == 0 || people[len(people)-1].UserId != r.UserID {
			people = append(people, CollectorProgress{UserId: r.UserID, Name: r.Name, Email: r.Email})
		}
		person := &people[len(people)-1]
		camp := CollectorProgressCampaign{CreatedAt: r.CreatedAt, CampaignId: r.CampaignID, CampaignTitle: r.CampaignTitle,
			CampaignStatus: r.CampaignStatus, DistributionMode: r.DistributionMode}
		// A blank assignment includes a draft row even before the collector
		// starts. Keep one placeholder only if there are no actual records.
		for i, row := range group {
			if r.DistributionMode == "collector_open" && row.AssignmentStatus == "todo" &&
				(row.SubStatus == "" || row.SubStatus == "draft") &&
				(i < len(group)-1 || camp.AssignedCount > 0) {
				camp.OpenSlotCount++
				continue
			}
			camp.AssignedCount++
			progress, review := "未填写", "—"
			switch {
			case row.SubStatus == "approved":
				camp.ApprovedCount++
				progress, review = "已通过", "已通过"
			case row.SubStatus == "submitted":
				camp.PendingReviewCount++
				progress, review = "待审核", "待审核"
			case row.SubStatus == "rejected" || row.AssignmentStatus == "rejected":
				// Saving edits can change the submission to draft before resubmission.
				camp.RejectedCount++
				progress, review = "待重提", "已驳回"
			case row.AssignmentStatus == "in_progress":
				progress = "草稿"
			}
			if details {
				records = append(records, CollectorProgressDetail{
					AssignmentId: row.AssignmentID, UserId: r.UserID, Name: r.Name, Email: r.Email,
					CampaignId: r.CampaignID, CampaignTitle: r.CampaignTitle, TemplateTitle: row.TemplateTitle,
					HospitalName: row.HospitalName, Progress: progress, ReviewStatus: review,
					AddedDeviceCount: row.AddedDeviceCount,
					SubmittedAt:      row.SubmittedAt, ReviewedAt: row.ReviewedAt, Schema: row.Schema, Answers: row.Answers,
				})
			}
		}
		// Assigned/submitted are goals. Review counters always count actual forms.
		if IsCollectorChoice(r.DistributionMode) {
			camp.AssignedCount = 1
		}
		camp.SubmittedCount = min(camp.AssignedCount, camp.ApprovedCount+camp.PendingReviewCount)
		camp.InProgressCount = camp.AssignedCount - camp.SubmittedCount
		person.AssignedCount += camp.AssignedCount
		person.SubmittedCount += camp.SubmittedCount
		person.InProgressCount += camp.InProgressCount
		person.PendingReviewCount += camp.PendingReviewCount
		person.ApprovedCount += camp.ApprovedCount
		person.RejectedCount += camp.RejectedCount
		person.OpenSlotCount += camp.OpenSlotCount
		person.Campaigns = append(person.Campaigns, camp)
	}
	return people, records
}

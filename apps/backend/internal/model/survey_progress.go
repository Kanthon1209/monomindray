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
	UserID           int64
	Name             string
	Email            string
	CampaignID       int64
	CampaignTitle    string
	CampaignStatus   string
	AssignmentID     int64
	AssignmentStatus string
	HospitalID       *int64
	SubStatus        string
}

type CollectorProgressDetail struct {
	AssignmentId  int64
	UserId        int64
	Name          string
	Email         string
	CampaignId    int64
	CampaignTitle string
	TemplateTitle string
	HospitalName  string
	Progress      string
	SubmittedAt   *time.Time
	ReviewStatus  string
	ReviewedAt    *time.Time
}

type collectorProgressExportRow struct {
	collectorProgressRow
	TemplateTitle string
	HospitalName  string
	SubmittedAt   *time.Time
	ReviewedAt    *time.Time
}

func (m *surveyModel) ListCollectorProgress(ctx context.Context) ([]CollectorProgress, error) {
	rows, err := m.conn.Query(ctx, `
		SELECT u.id,
		       COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知'),
		       COALESCE(u.email, ''),
		       c.id, c.title, c.status,
		       a.id, a.status, a.hospital_id,
		       COALESCE(s.status, '')
		FROM survey_assignments a
		JOIN users u ON u.id = a.assignee_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		ORDER BY COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知'), c.id, a.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var raw []collectorProgressRow
	for rows.Next() {
		var r collectorProgressRow
		if err := rows.Scan(
			&r.UserID, &r.Name, &r.Email,
			&r.CampaignID, &r.CampaignTitle, &r.CampaignStatus,
			&r.AssignmentID, &r.AssignmentStatus, &r.HospitalID, &r.SubStatus,
		); err != nil {
			return nil, err
		}
		raw = append(raw, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	type key struct {
		UserID     int64
		CampaignID int64
	}
	type bucket struct {
		meta collectorProgressRow
		rows []collectorProgressRow
	}
	groups := map[key]*bucket{}
	order := []key{}
	for _, r := range raw {
		k := key{UserID: r.UserID, CampaignID: r.CampaignID}
		b, ok := groups[k]
		if !ok {
			b = &bucket{meta: r}
			groups[k] = b
			order = append(order, k)
		}
		b.rows = append(b.rows, r)
	}

	isFinished := func(subStatus string) bool {
		return subStatus == "submitted" || subStatus == "approved" || subStatus == "rejected"
	}
	isOpenSlot := func(items []collectorProgressRow, idx int) bool {
		r := items[idx]
		if r.AssignmentStatus != "todo" {
			return false
		}
		if r.HospitalID != nil {
			return false
		}
		if r.SubStatus != "" && r.SubStatus != "draft" {
			return false
		}
		for i, other := range items {
			if i == idx {
				continue
			}
			if isFinished(other.SubStatus) {
				return true
			}
		}
		return false
	}

	outByUser := map[int64]*CollectorProgress{}
	userOrder := []int64{}
	for _, k := range order {
		b := groups[k]
		camp := CollectorProgressCampaign{
			CampaignId:     b.meta.CampaignID,
			CampaignTitle:  b.meta.CampaignTitle,
			CampaignStatus: b.meta.CampaignStatus,
		}
		for i, r := range b.rows {
			if isOpenSlot(b.rows, i) {
				camp.OpenSlotCount++
				continue
			}
			camp.AssignedCount++
			switch r.SubStatus {
			case "submitted":
				camp.SubmittedCount++
				camp.PendingReviewCount++
			case "approved":
				camp.SubmittedCount++
				camp.ApprovedCount++
			case "rejected":
				camp.SubmittedCount++
				camp.RejectedCount++
			default:
				camp.InProgressCount++
			}
		}
		item, ok := outByUser[k.UserID]
		if !ok {
			item = &CollectorProgress{
				UserId:    b.meta.UserID,
				Name:      b.meta.Name,
				Email:     b.meta.Email,
				Campaigns: []CollectorProgressCampaign{},
			}
			outByUser[k.UserID] = item
			userOrder = append(userOrder, k.UserID)
		}
		item.AssignedCount += camp.AssignedCount
		item.SubmittedCount += camp.SubmittedCount
		item.PendingReviewCount += camp.PendingReviewCount
		item.ApprovedCount += camp.ApprovedCount
		item.RejectedCount += camp.RejectedCount
		item.InProgressCount += camp.InProgressCount
		item.OpenSlotCount += camp.OpenSlotCount
		item.Campaigns = append(item.Campaigns, camp)
	}

	out := make([]CollectorProgress, 0, len(userOrder))
	for _, id := range userOrder {
		out = append(out, *outByUser[id])
	}
	return out, nil
}

func (m *surveyModel) ListCollectorProgressExport(ctx context.Context) ([]CollectorProgress, []CollectorProgressDetail, error) {
	rows, err := m.conn.Query(ctx, `
		SELECT u.id,
		       COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知'),
		       COALESCE(u.email, ''),
		       c.id, c.title, c.status,
		       a.id, a.status, a.hospital_id,
		       COALESCE(s.status, ''),
		       COALESCE(t.title, ''),
		       COALESCE(NULLIF(TRIM(h.name), ''), ''),
		       s.submitted_at, s.reviewed_at
		FROM survey_assignments a
		JOIN users u ON u.id = a.assignee_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN survey_templates t ON t.id = c.template_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		LEFT JOIN hospitals h ON h.id = COALESCE(a.hospital_id, s.hospital_id)
		ORDER BY COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知'), c.id, a.id`)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	var raw []collectorProgressExportRow
	for rows.Next() {
		var r collectorProgressExportRow
		if err := rows.Scan(
			&r.UserID, &r.Name, &r.Email,
			&r.CampaignID, &r.CampaignTitle, &r.CampaignStatus,
			&r.AssignmentID, &r.AssignmentStatus, &r.HospitalID, &r.SubStatus,
			&r.TemplateTitle, &r.HospitalName, &r.SubmittedAt, &r.ReviewedAt,
		); err != nil {
			return nil, nil, err
		}
		raw = append(raw, r)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}

	type key struct {
		UserID     int64
		CampaignID int64
	}
	type bucket struct {
		meta collectorProgressExportRow
		rows []collectorProgressExportRow
	}
	groups := map[key]*bucket{}
	order := []key{}
	for _, r := range raw {
		k := key{UserID: r.UserID, CampaignID: r.CampaignID}
		b, ok := groups[k]
		if !ok {
			b = &bucket{meta: r}
			groups[k] = b
			order = append(order, k)
		}
		b.rows = append(b.rows, r)
	}

	isFinished := func(subStatus string) bool {
		return subStatus == "submitted" || subStatus == "approved" || subStatus == "rejected"
	}
	isOpenSlot := func(items []collectorProgressExportRow, idx int) bool {
		r := items[idx]
		if r.AssignmentStatus != "todo" {
			return false
		}
		if r.HospitalID != nil {
			return false
		}
		if r.SubStatus != "" && r.SubStatus != "draft" {
			return false
		}
		for i, other := range items {
			if i == idx {
				continue
			}
			if isFinished(other.SubStatus) {
				return true
			}
		}
		return false
	}
	progressOf := func(open bool, subStatus string) (progress, review string) {
		if open {
			return "可继续", "—"
		}
		switch subStatus {
		case "submitted":
			return "待审", "待审核"
		case "approved":
			return "已通过", "已通过"
		case "rejected":
			return "驳回", "已驳回"
		default:
			return "未提交", "—"
		}
	}

	outByUser := map[int64]*CollectorProgress{}
	userOrder := []int64{}
	var details []CollectorProgressDetail
	for _, k := range order {
		b := groups[k]
		camp := CollectorProgressCampaign{
			CampaignId:     b.meta.CampaignID,
			CampaignTitle:  b.meta.CampaignTitle,
			CampaignStatus: b.meta.CampaignStatus,
		}
		for i, r := range b.rows {
			open := isOpenSlot(b.rows, i)
			prog, rev := progressOf(open, r.SubStatus)
			det := CollectorProgressDetail{
				AssignmentId:  r.AssignmentID,
				UserId:        r.UserID,
				Name:          r.Name,
				Email:         r.Email,
				CampaignId:    r.CampaignID,
				CampaignTitle: r.CampaignTitle,
				TemplateTitle: r.TemplateTitle,
				HospitalName:  r.HospitalName,
				Progress:      prog,
				ReviewStatus:  rev,
			}
			if isFinished(r.SubStatus) {
				det.SubmittedAt = r.SubmittedAt
				det.ReviewedAt = r.ReviewedAt
			}
			details = append(details, det)
			if open {
				camp.OpenSlotCount++
				continue
			}
			camp.AssignedCount++
			switch r.SubStatus {
			case "submitted":
				camp.SubmittedCount++
				camp.PendingReviewCount++
			case "approved":
				camp.SubmittedCount++
				camp.ApprovedCount++
			case "rejected":
				camp.SubmittedCount++
				camp.RejectedCount++
			default:
				camp.InProgressCount++
			}
		}
		item, ok := outByUser[k.UserID]
		if !ok {
			item = &CollectorProgress{
				UserId:    b.meta.UserID,
				Name:      b.meta.Name,
				Email:     b.meta.Email,
				Campaigns: []CollectorProgressCampaign{},
			}
			outByUser[k.UserID] = item
			userOrder = append(userOrder, k.UserID)
		}
		item.AssignedCount += camp.AssignedCount
		item.SubmittedCount += camp.SubmittedCount
		item.PendingReviewCount += camp.PendingReviewCount
		item.ApprovedCount += camp.ApprovedCount
		item.RejectedCount += camp.RejectedCount
		item.InProgressCount += camp.InProgressCount
		item.OpenSlotCount += camp.OpenSlotCount
		item.Campaigns = append(item.Campaigns, camp)
	}

	out := make([]CollectorProgress, 0, len(userOrder))
	for _, id := range userOrder {
		out = append(out, *outByUser[id])
	}
	return out, details, nil
}

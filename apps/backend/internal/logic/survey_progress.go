package logic

import (
	"encoding/json"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func (l *SurveyLogic) ListCollectorProgress() (*types.ListCollectorProgressResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	items, err := l.svcCtx.SurveyModel.ListCollectorProgress(l.ctx)
	if err != nil {
		return nil, ErrInternal
	}
	return &types.ListCollectorProgressResponse{Items: progressItems(items)}, nil
}

func (l *SurveyLogic) ListSurveyReviewEvents() (*types.ListSurveyReviewEventsResponse, error) {
	if _, err := l.approvedAdminID(); err != nil {
		return nil, err
	}
	events, err := l.svcCtx.SurveyModel.ListSurveyReviewEvents(l.ctx)
	if err != nil {
		return nil, ErrInternal
	}
	items := make([]types.SurveyReviewEvent, 0, len(events))
	for _, e := range events {
		items = append(items, types.SurveyReviewEvent{
			Id: e.ID, AssignmentId: e.AssignmentID, Reviewer: e.Reviewer,
			Action: e.Action, Note: e.Note, OccurredAt: formatTime(e.OccurredAt),
		})
	}
	return &types.ListSurveyReviewEventsResponse{Items: items}, nil
}

func (l *SurveyLogic) ListCollectorProgressExport() (*types.ListCollectorProgressExportResponse, error) {
	if err := requireAdmin(authx.RoleFromCtx(l.ctx)); err != nil {
		return nil, err
	}
	items, details, err := l.svcCtx.SurveyModel.ListCollectorProgressExport(l.ctx)
	if err != nil {
		return nil, ErrInternal
	}
	detOut := make([]types.CollectorProgressDetail, 0, len(details))
	for _, d := range details {
		row := types.CollectorProgressDetail{
			AddedDeviceCount: d.AddedDeviceCount,
			AssignmentId:     d.AssignmentId, UserId: d.UserId, Name: d.Name, Email: d.Email,
			CampaignId: d.CampaignId, CampaignTitle: d.CampaignTitle, TemplateTitle: d.TemplateTitle,
			HospitalName: d.HospitalName, Progress: d.Progress, ReviewStatus: d.ReviewStatus,
		}
		if row.HospitalName == "" && len(d.Answers) > 0 {
			var answers map[string]any
			if json.Unmarshal(d.Answers, &answers) == nil {
				row.HospitalName = extractHospitalNameFromAnswers(d.Schema, answers)
			}
		}
		if d.SubmittedAt != nil {
			row.SubmittedAt = formatTime(*d.SubmittedAt)
		}
		if d.ReviewedAt != nil {
			row.ReviewedAt = formatTime(*d.ReviewedAt)
		}
		detOut = append(detOut, row)
	}
	return &types.ListCollectorProgressExportResponse{Items: progressItems(items), Details: detOut}, nil
}

func progressItems(items []model.CollectorProgress) []types.CollectorProgressItem {
	out := make([]types.CollectorProgressItem, 0, len(items))
	for _, it := range items {
		camps := make([]types.CollectorProgressCampaign, 0, len(it.Campaigns))
		for _, c := range it.Campaigns {
			camps = append(camps, types.CollectorProgressCampaign{
				CreatedAt: formatTime(c.CreatedAt), DistributionMode: c.DistributionMode,
				CampaignId: c.CampaignId, CampaignTitle: c.CampaignTitle, CampaignStatus: c.CampaignStatus,
				AssignedCount: c.AssignedCount, SubmittedCount: c.SubmittedCount,
				PendingReviewCount: c.PendingReviewCount, ApprovedCount: c.ApprovedCount,
				RejectedCount: c.RejectedCount, InProgressCount: c.InProgressCount,
				OpenSlotCount: c.OpenSlotCount,
			})
		}
		out = append(out, types.CollectorProgressItem{
			UserId: it.UserId, Name: it.Name, Email: it.Email,
			AssignedCount: it.AssignedCount, SubmittedCount: it.SubmittedCount,
			PendingReviewCount: it.PendingReviewCount, ApprovedCount: it.ApprovedCount,
			RejectedCount: it.RejectedCount, InProgressCount: it.InProgressCount,
			OpenSlotCount: it.OpenSlotCount, Campaigns: camps,
		})
	}
	return out
}

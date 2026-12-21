package logic

import (
	"encoding/json"
	"strings"
	"time"

	"mindray/internal/model"
	"mindray/internal/types"
)

func toSurveyTemplateInfo(t *model.SurveyTemplate) types.SurveyTemplateInfo {
	schema := t.Schema
	if len(schema) == 0 {
		schema = json.RawMessage(`{"fields":[]}`)
	}
	return types.SurveyTemplateInfo{
		Id: t.Id, Code: t.Code, Title: t.Title, Description: t.Description,
		Schema: schema, Version: t.Version, Status: t.Status,
	}
}

func toSurveyCampaignInfo(c *model.SurveyCampaign, assigns []types.SurveyAssignmentBrief) types.SurveyCampaignInfo {
	mode := c.DistributionMode
	if mode == "" {
		mode = "hospital"
	}
	info := types.SurveyCampaignInfo{
		Id: c.Id, TemplateId: c.TemplateId, TemplateCode: c.TemplateCode, TemplateTitle: c.TemplateTitle,
		Title: c.Title, Description: c.Description, Status: c.Status,
		Defaults: c.Defaults, LockedKeys: c.LockedKeys, DistributionMode: mode,
		AssignmentCount: c.AssignmentCount, ApprovedCount: c.ApprovedCount,
		PendingReviewCount: c.PendingReviewCount, RejectedCount: c.RejectedCount,
		OpenSlotCount: c.OpenSlotCount, ProgressStatus: campaignProgressStatus(c),
		CreatedAt: formatTime(c.CreatedAt), Revision: c.UpdatedAt.UTC().Format(time.RFC3339Nano),
		MemberIds: c.MemberIDs, AssigneeNames: c.AssigneeNames, Assignments: assigns,
	}
	if c.DueAt != nil {
		info.DueAt = formatTime(*c.DueAt)
	}
	return info
}

// campaignProgressStatus derives the badge shown on the campaign list.
// collector_open always spawns a leftover empty todo after each submit, so the
// raw campaign.status stays "active" even when every real submission is done.
func campaignProgressStatus(c *model.SurveyCampaign) string {
	switch c.Status {
	case "closed":
		return "closed"
	case "draft":
		return "draft"
	}
	if c.PendingReviewCount > 0 {
		return "pending_review"
	}
	unfinished := c.AssignmentCount - c.ApprovedCount - c.RejectedCount - c.PendingReviewCount - c.OpenSlotCount
	if unfinished < 0 {
		unfinished = 0
	}
	if unfinished == 0 && c.ApprovedCount > 0 && c.RejectedCount == 0 {
		return "approved"
	}
	if unfinished == 0 && c.RejectedCount > 0 {
		return "rejected"
	}
	return "active"
}

func toSurveyAssignmentInfo(a *model.SurveyAssignment, answers map[string]any, note string) types.SurveyAssignmentInfo {
	schema := a.Schema
	if len(schema) == 0 {
		schema = json.RawMessage(`{"fields":[]}`)
	}
	hospitalOpen := a.HospitalId == nil || (a.HospitalId != nil && *a.HospitalId <= 0)
	info := types.SurveyAssignmentInfo{
		Id: a.Id, CampaignId: a.CampaignId, CampaignTitle: a.CampaignTitle, CampaignStatus: a.CampaignStatus, DistributionMode: a.DistributionMode,
		Status: a.Status, HospitalId: a.HospitalId, HospitalName: a.HospitalName, HospitalOpen: hospitalOpen,
		TemplateId: a.TemplateId, TemplateCode: a.TemplateCode, TemplateTitle: a.TemplateTitle,
		Schema: schema, SubmissionId: a.SubmissionId, SubmissionStatus: a.SubmissionStatus,
		Answers: answers, ReviewNote: note,
	}
	if a.DueAt != nil {
		info.DueAt = formatTime(*a.DueAt)
	}
	return info
}

func toSurveySubmissionInfo(s *model.SurveySubmission) types.SurveySubmissionInfo {
	hospitalName := strings.TrimSpace(s.HospitalName)
	if hospitalName == "" {
		hospitalName = extractHospitalNameFromAnswers(s.Schema, s.Answers)
	}
	info := types.SurveySubmissionInfo{
		Id: s.Id, AssignmentId: s.AssignmentId, CampaignTitle: s.CampaignTitle,
		AssigneeName: s.AssigneeName, AssigneeEmail: s.AssigneeEmail, CollectorName: s.CollectorName,
		HospitalId: s.HospitalId, HospitalName: hospitalName, Answers: s.Answers, Schema: s.Schema,
		Status: s.Status, ReviewNote: s.ReviewNote,
	}
	if s.SubmittedAt != nil {
		info.SubmittedAt = formatTime(*s.SubmittedAt)
	}
	if s.ReviewedAt != nil {
		info.ReviewedAt = formatTime(*s.ReviewedAt)
	}
	if info.Answers == nil {
		info.Answers = map[string]any{}
	}
	return info
}

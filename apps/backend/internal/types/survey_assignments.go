package types

import (
	"encoding/json"
)

type (
	SurveyAssignmentInfo struct {
		Id               int64           `json:"id"`
		CampaignId       int64           `json:"campaignId"`
		CampaignTitle    string          `json:"campaignTitle,omitempty"`
		CampaignStatus   string          `json:"campaignStatus,omitempty"`
		DistributionMode string          `json:"distributionMode,omitempty"`
		DueAt            string          `json:"dueAt,omitempty"`
		Status           string          `json:"status"`
		HospitalId       *int64          `json:"hospitalId,omitempty"`
		HospitalName     string          `json:"hospitalName,omitempty"`
		HospitalOpen     bool            `json:"hospitalOpen,omitempty"`
		TemplateId       int64           `json:"templateId"`
		TemplateCode     string          `json:"templateCode,omitempty"`
		TemplateTitle    string          `json:"templateTitle,omitempty"`
		Schema           json.RawMessage `json:"schema,omitempty"`
		SubmissionId     *int64          `json:"submissionId,omitempty"`
		SubmissionStatus string          `json:"submissionStatus,omitempty"`
		Answers          map[string]any  `json:"answers,omitempty"`
		LockedKeys       []string        `json:"lockedKeys,omitempty"`
		ReviewNote       string          `json:"reviewNote,omitempty"`
	}
	UnlockSurveyPreviewRequest struct {
		Password string `json:"password"`
	}
	SurveyPreviewCollector struct {
		Id    int64  `json:"id"`
		Name  string `json:"name"`
		Email string `json:"email"`
	}
	SurveyPreviewCollectorsResponse struct {
		Items []SurveyPreviewCollector `json:"items"`
	}
	SurveyPreviewTasksRequest struct {
		CollectorId int64 `path:"collectorId"`
		Page        int   `form:"page,optional"`
	}
	SurveyPreviewFormRequest struct {
		CollectorId int64 `path:"collectorId"`
		Id          int64 `path:"id"`
	}
	ListMySurveyAssignmentsRequest struct {
		Status   string `form:"status,optional"`
		Page     int    `form:"page,optional"`
		PageSize int    `form:"pageSize,optional"`
	}
	ListMySurveyAssignmentsResponse struct {
		Total int64                  `json:"total"`
		Items []SurveyAssignmentInfo `json:"items"`
	}
	SurveyAssignmentResponse struct {
		Assignment SurveyAssignmentInfo `json:"assignment"`
	}
	SaveSurveyAnswersRequest struct {
		Answers    map[string]any `json:"answers"`
		HospitalId *int64         `json:"hospitalId,optional"`
	}
)

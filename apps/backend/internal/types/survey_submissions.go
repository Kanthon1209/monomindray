package types

import (
	"encoding/json"
)

type (
	SurveySubmissionInfo struct {
		Id            int64           `json:"id"`
		AssignmentId  int64           `json:"assignmentId"`
		CampaignTitle string          `json:"campaignTitle,omitempty"`
		AssigneeName  string          `json:"assigneeName,omitempty"`
		AssigneeEmail string          `json:"assigneeEmail,omitempty"`
		CollectorName string          `json:"collectorName,omitempty"`
		HospitalId    *int64          `json:"hospitalId,omitempty"`
		HospitalName  string          `json:"hospitalName,omitempty"`
		Answers       map[string]any  `json:"answers"`
		Schema        json.RawMessage `json:"schema,omitempty"`
		Status        string          `json:"status"`
		SubmittedAt   string          `json:"submittedAt,omitempty"`
		ReviewedAt    string          `json:"reviewedAt,omitempty"`
		ReviewNote    string          `json:"reviewNote,omitempty"`
	}
	ListSurveySubmissionsRequest struct {
		Status   string `form:"status,optional"`
		Page     int    `form:"page,optional"`
		PageSize int    `form:"pageSize,optional"`
	}
	ListSurveySubmissionsResponse struct {
		Total int64                  `json:"total"`
		Items []SurveySubmissionInfo `json:"items"`
	}
	SurveySubmissionResponse struct {
		Submission       SurveySubmissionInfo `json:"submission"`
		NextAssignmentId *int64               `json:"nextAssignmentId,omitempty"`
	}
	ReviewSurveySubmissionRequest struct {
		Note       string         `json:"note,optional"`
		Answers    map[string]any `json:"answers,optional"`
		HospitalId *int64         `json:"hospitalId,optional"`
	}
	UpdateSurveySubmissionAnswersRequest struct {
		Answers    map[string]any `json:"answers"`
		HospitalId *int64         `json:"hospitalId,optional"`
	}
	UnapproveSurveySubmissionResponse struct {
		Submission      SurveySubmissionInfo `json:"submission"`
		PublishRollback string               `json:"publishRollback"`
		Message         string               `json:"message,omitempty"`
	}
	ApprovePreviewHospital struct {
		Id       int64  `json:"id,omitempty"`
		Name     string `json:"name"`
		Province string `json:"province,omitempty"`
		City     string `json:"city,omitempty"`
	}
	ApprovePreviewChange struct {
		Group  string `json:"group"`
		Label  string `json:"label"`
		Before string `json:"before"`
		After  string `json:"after"`
	}
	ApproveSurveyPreviewResponse struct {
		Action          string                 `json:"action"`
		RequiresConfirm bool                   `json:"requiresConfirm"`
		Message         string                 `json:"message,omitempty"`
		Hospital        ApprovePreviewHospital `json:"hospital"`
		Changes         []ApprovePreviewChange `json:"changes"`
	}
)

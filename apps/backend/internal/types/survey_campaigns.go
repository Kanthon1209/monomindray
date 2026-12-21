package types

type (
	SurveyAssignmentBrief struct {
		Id               int64  `json:"id"`
		AssigneeId       int64  `json:"assigneeId"`
		AssigneeName     string `json:"assigneeName,omitempty"`
		AssigneeEmail    string `json:"assigneeEmail,omitempty"`
		HospitalId       *int64 `json:"hospitalId,omitempty"`
		HospitalName     string `json:"hospitalName,omitempty"`
		Status           string `json:"status"`
		SubmissionId     *int64 `json:"submissionId,omitempty"`
		SubmissionStatus string `json:"submissionStatus,omitempty"`
		DeletionRevision string `json:"deletionRevision,omitempty"`
	}
	SurveyCampaignInfo struct {
		Id                 int64                   `json:"id"`
		TemplateId         int64                   `json:"templateId"`
		TemplateCode       string                  `json:"templateCode,omitempty"`
		TemplateTitle      string                  `json:"templateTitle,omitempty"`
		Title              string                  `json:"title"`
		Description        string                  `json:"description,omitempty"`
		DueAt              string                  `json:"dueAt,omitempty"`
		Status             string                  `json:"status"`
		Defaults           map[string]string       `json:"defaults,omitempty"`
		LockedKeys         []string                `json:"lockedKeys,omitempty"`
		DistributionMode   string                  `json:"distributionMode,omitempty"`
		AssignmentCount    int                     `json:"assignmentCount"`
		ApprovedCount      int                     `json:"approvedCount"`
		PendingReviewCount int                     `json:"pendingReviewCount"`
		RejectedCount      int                     `json:"rejectedCount"`
		OpenSlotCount      int                     `json:"openSlotCount"`
		ProgressStatus     string                  `json:"progressStatus,omitempty"`
		Revision           string                  `json:"revision"`
		CreatedAt          string                  `json:"createdAt,omitempty"`
		MemberIds          []int64                 `json:"memberIds,omitempty"`
		AssigneeNames      []string                `json:"assigneeNames,omitempty"`
		Assignments        []SurveyAssignmentBrief `json:"assignments,omitempty"`
	}
	SurveyCampaignAllocation struct {
		AssigneeId  int64   `json:"assigneeId"`
		HospitalIds []int64 `json:"hospitalIds,optional"`
	}
	AddSurveyCampaignAssignmentsRequest struct {
		Allocations []SurveyCampaignAllocation `json:"allocations"`
	}
	SurveyCampaignTransfer struct {
		AssignmentId int64 `json:"assignmentId"`
		AssigneeId   int64 `json:"assigneeId"`
	}
	SurveyAnswerDeletion struct {
		AssignmentId int64  `json:"assignmentId"`
		Revision     string `json:"revision"`
	}
	UpdateSurveyCampaignRequest struct {
		AnswerDeletions      []SurveyAnswerDeletion     `json:"answerDeletions,optional"`
		DeletionConfirmation string                     `json:"deletionConfirmation,optional"`
		Title                string                     `json:"title"`
		Revision             string                     `json:"revision"`
		Additions            []SurveyCampaignAllocation `json:"additions,optional"`
		Transfers            []SurveyCampaignTransfer   `json:"transfers,optional"`
		Removals             []int64                    `json:"removals,optional"`
	}
	CreateSurveyCampaignRequest struct {
		TemplateId  int64             `json:"templateId"`
		Title       string            `json:"title"`
		Description string            `json:"description,optional"`
		DueAt       string            `json:"dueAt,optional"`
		Defaults    map[string]string `json:"defaults,optional"`
		LockedKeys  []string          `json:"lockedKeys,optional"`
		// Hospital campaigns accept per-member allocations or the legacy single-assignee shape.
		Allocations      []SurveyCampaignAllocation `json:"allocations,optional"`
		DistributionMode string                     `json:"distributionMode,optional"`
		AssigneeId       int64                      `json:"assigneeId,optional"`
		HospitalIds      []int64                    `json:"hospitalIds,optional"`
		AssigneeIds      []int64                    `json:"assigneeIds,optional"`
	}
	ListSurveyCampaignsRequest struct {
		Status   string `form:"status,optional"`
		Page     int    `form:"page,optional"`
		PageSize int    `form:"pageSize,optional"`
	}
	ListSurveyCampaignsResponse struct {
		Total int64                `json:"total"`
		Items []SurveyCampaignInfo `json:"items"`
	}
	SurveyCampaignResponse struct {
		Campaign SurveyCampaignInfo `json:"campaign"`
	}
)

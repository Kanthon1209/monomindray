package types

type (
	CollectorProgressCampaign struct {
		CreatedAt          string `json:"createdAt"`
		DistributionMode   string `json:"distributionMode"`
		CampaignId         int64  `json:"campaignId"`
		CampaignTitle      string `json:"campaignTitle"`
		CampaignStatus     string `json:"campaignStatus,omitempty"`
		AssignedCount      int    `json:"assignedCount"`
		SubmittedCount     int    `json:"submittedCount"`
		PendingReviewCount int    `json:"pendingReviewCount"`
		ApprovedCount      int    `json:"approvedCount"`
		RejectedCount      int    `json:"rejectedCount"`
		InProgressCount    int    `json:"inProgressCount"`
		OpenSlotCount      int    `json:"openSlotCount"`
	}
	CollectorProgressItem struct {
		UserId             int64                       `json:"userId"`
		Name               string                      `json:"name"`
		Email              string                      `json:"email,omitempty"`
		AssignedCount      int                         `json:"assignedCount"`
		SubmittedCount     int                         `json:"submittedCount"`
		PendingReviewCount int                         `json:"pendingReviewCount"`
		ApprovedCount      int                         `json:"approvedCount"`
		RejectedCount      int                         `json:"rejectedCount"`
		InProgressCount    int                         `json:"inProgressCount"`
		OpenSlotCount      int                         `json:"openSlotCount"`
		Campaigns          []CollectorProgressCampaign `json:"campaigns"`
	}
	ListCollectorProgressResponse struct {
		Items []CollectorProgressItem `json:"items"`
	}
	SurveyReviewEvent struct {
		Id           int64  `json:"id"`
		AssignmentId int64  `json:"assignmentId"`
		Reviewer     string `json:"reviewer"`
		Action       string `json:"action"`
		OccurredAt   string `json:"occurredAt"`
		Note         string `json:"note,omitempty"`
	}
	ListSurveyReviewEventsResponse struct {
		Items []SurveyReviewEvent `json:"items"`
	}
	CollectorProgressDetail struct {
		AddedDeviceCount *int   `json:"addedDeviceCount,omitempty"`
		AssignmentId     int64  `json:"assignmentId"`
		UserId           int64  `json:"userId"`
		Name             string `json:"name"`
		Email            string `json:"email,omitempty"`
		CampaignId       int64  `json:"campaignId"`
		CampaignTitle    string `json:"campaignTitle"`
		TemplateTitle    string `json:"templateTitle,omitempty"`
		HospitalName     string `json:"hospitalName,omitempty"`
		Progress         string `json:"progress"`
		SubmittedAt      string `json:"submittedAt,omitempty"`
		ReviewStatus     string `json:"reviewStatus"`
		ReviewedAt       string `json:"reviewedAt,omitempty"`
	}
	ListCollectorProgressExportResponse struct {
		Items   []CollectorProgressItem   `json:"items"`
		Details []CollectorProgressDetail `json:"details"`
	}
)

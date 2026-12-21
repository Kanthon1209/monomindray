package types

type UpdateDisplayPreferencesRequest struct {
	ShowUnsetStageCustomers *bool `json:"showUnsetStageCustomers,optional"`
	ShowSubmissionLog       *bool `json:"showSubmissionLog,optional"`
}

type DisplayPreferencesResponse struct {
	ShowUnsetStageCustomers bool `json:"showUnsetStageCustomers"`
	ShowSubmissionLog       bool `json:"showSubmissionLog"`
}

package types

import (
	"encoding/json"
)

type (
	// ---- surveys ----
	SurveyTemplateInfo struct {
		Id          int64           `json:"id"`
		Code        string          `json:"code"`
		Title       string          `json:"title"`
		Description string          `json:"description,omitempty"`
		Schema      json.RawMessage `json:"schema"`
		Version     int             `json:"version"`
		Status      string          `json:"status"`
	}
	ListSurveyTemplatesResponse struct {
		Items []SurveyTemplateInfo `json:"items"`
	}
	SurveyTemplateResponse struct {
		Template SurveyTemplateInfo `json:"template"`
	}
	CreateSurveyTemplateRequest struct {
		Code        string         `json:"code"`
		Title       string         `json:"title"`
		Description string         `json:"description,optional"`
		Schema      map[string]any `json:"schema,optional"`
		Status      string         `json:"status,optional"`
	}
	UpdateSurveyTemplateRequest struct {
		Title       string         `json:"title,optional"`
		Description string         `json:"description,optional"`
		Schema      map[string]any `json:"schema"`
		Status      string         `json:"status,optional"`
	}
)

package types

type (
	// ---- assay projects (检测项目字典 / 层级树) ----
	AssayProjectInfo struct {
		Id           int64    `json:"id"`
		Code         string   `json:"code,omitempty"`
		Name         string   `json:"name"`
		ParentCode   string   `json:"parentCode,omitempty"`
		Kind         string   `json:"kind,omitempty"` // line|category|item
		SortOrder    int      `json:"sortOrder,omitempty"`
		LineCategory string   `json:"lineCategory,omitempty"`
		Company      string   `json:"company,omitempty"`
		Aliases      []string `json:"aliases"`
		// Ownership is derived from company (own=迈瑞/Mindray, else competitor); not a stored flag.
		Ownership  string `json:"ownership"` // own | competitor
		Status     string `json:"status"`
		UsageCount int64  `json:"usageCount"`
		CreatedAt  string `json:"createdAt,omitempty"`
		UpdatedAt  string `json:"updatedAt,omitempty"`
	}
	AssayTreeNode struct {
		Status    string          `json:"status,omitempty"`
		Code      string          `json:"code"`
		Name      string          `json:"name"`
		Kind      string          `json:"kind"`
		SortOrder int             `json:"sortOrder"`
		Children  []AssayTreeNode `json:"children,omitempty"`
	}
	ListAssayTreeResponse struct {
		Items []AssayTreeNode `json:"items"`
	}
	ListAssayProjectsRequest struct {
		Keyword   string `form:"keyword,optional"`
		Company   string `form:"company,optional"`
		Line      string `form:"line,optional"`
		Status    string `form:"status,optional"`
		Kind      string `form:"kind,optional"`      // line|category|item|all
		Ownership string `form:"ownership,optional"` // own | competitor | all
		Page      int    `form:"page,optional"`
		PageSize  int    `form:"pageSize,optional"`
	}
	ListAssayProjectsResponse struct {
		Total     int64              `json:"total"`
		Items     []AssayProjectInfo `json:"items"`
		Companies []string           `json:"companies"`
	}
	AssayProjectUpsertRequest struct {
		Code         string   `json:"code,optional"`
		Name         string   `json:"name"`
		ParentCode   string   `json:"parentCode,optional"`
		Kind         string   `json:"kind,optional"`
		SortOrder    int      `json:"sortOrder,optional"`
		LineCategory string   `json:"lineCategory,optional"`
		Company      string   `json:"company,optional"`
		Aliases      []string `json:"aliases,optional"`
		Status       string   `json:"status,optional"`
	}
	AssayProjectResponse struct {
		Project AssayProjectInfo `json:"project"`
	}
	AssayProjectOption struct {
		Id        int64  `json:"id"`
		Code      string `json:"code,omitempty"`
		Name      string `json:"name"`
		Company   string `json:"company,omitempty"`
		Ownership string `json:"ownership"`
	}
	ListAssayProjectOptionsResponse struct {
		Items []AssayProjectOption `json:"items"`
	}
	HospitalAssayItem struct {
		Code string `json:"code"`
		Name string `json:"name"`
	}
	HospitalAssayCategory struct {
		Code      string              `json:"code"`
		Name      string              `json:"name"`
		LineCode  string              `json:"lineCode,omitempty"`
		LineName  string              `json:"lineName,omitempty"`
		ItemCount int                 `json:"itemCount"`
		Items     []HospitalAssayItem `json:"items"`
	}
	HospitalAssayCompetitorDevice struct {
		DeviceId  int64    `json:"deviceId"`
		Brand     string   `json:"brand"`
		Model     string   `json:"model"`
		ItemCodes []string `json:"itemCodes,omitempty"`
		ItemNames []string `json:"itemNames,omitempty"`
	}
	HospitalAssayCompetitorCategory struct {
		Code     string                          `json:"code"`
		Name     string                          `json:"name"`
		LineCode string                          `json:"lineCode,omitempty"`
		LineName string                          `json:"lineName,omitempty"`
		Devices  []HospitalAssayCompetitorDevice `json:"devices"`
	}
	HospitalAssaysResponse struct {
		Codes        []string                          `json:"codes"`
		Names        []string                          `json:"names,omitempty"`
		Categories   []HospitalAssayCategory           `json:"categories,omitempty"`
		Competitors  []HospitalAssayCompetitorCategory `json:"competitors,omitempty"`
		MindrayLines []string                          `json:"mindrayLines,omitempty"`
	}
	ReplaceHospitalAssaysRequest struct {
		Codes  []string `json:"codes"`
		Source string   `json:"source,optional"` // own|competitor|...
	}
)

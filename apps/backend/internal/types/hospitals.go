package types

type (
	HospitalInfo struct {
		Id                 int64             `json:"id"`
		Name               string            `json:"name"`
		Province           string            `json:"province"`
		City               string            `json:"city"`
		District           string            `json:"district,omitempty"`
		Level              string            `json:"level"`
		Type               string            `json:"type"`
		Status             string            `json:"status"`
		Address            string            `json:"address,omitempty"`
		Remark             string            `json:"remark,omitempty"`
		CustomerCode       string            `json:"customerCode,omitempty"`
		Region             string            `json:"region,omitempty"`
		BranchOffice       string            `json:"branchOffice,omitempty"`
		Archive            map[string]any    `json:"archive,omitempty"`
		Attributes         map[string]string `json:"attributes,omitempty"`
		Metrics            map[string]string `json:"metrics,omitempty"`
		DeviceCount        int               `json:"deviceCount"`
		DeviceModels       []string          `json:"deviceModels"`
		DeviceBrands       []string          `json:"deviceBrands,omitempty"`
		AssayNames         []string          `json:"assayNames,omitempty"`
		AssayCategoryCodes []string          `json:"assayCategoryCodes,omitempty"`
		CreatedAt          string            `json:"createdAt,omitempty"`
	}
	HospitalUpsertRequest struct {
		Name         string            `json:"name"`
		Province     string            `json:"province,optional"`
		City         string            `json:"city,optional"`
		District     string            `json:"district,optional"`
		Level        string            `json:"level,optional"`
		Type         string            `json:"type,optional"`
		Status       string            `json:"status,optional"`
		Address      string            `json:"address,optional"`
		Remark       string            `json:"remark,optional"`
		CustomerCode string            `json:"customerCode,optional"`
		Region       string            `json:"region,optional"`
		BranchOffice string            `json:"branchOffice,optional"`
		Attributes   map[string]string `json:"attributes,optional"`
	}
	IdPathRequest struct {
		Id int64 `path:"id"`
	}
	HospitalIdPathRequest struct {
		Id int64 `path:"id"`
	}
	ListHospitalsRequest struct {
		Province       string `form:"province,optional"`
		Level          string `form:"level,optional"`
		Type           string `form:"type,optional"`
		Status         string `form:"status,optional"`
		DeviceCategory string `form:"deviceCategory,optional"`
		DeviceModel    string `form:"deviceModel,optional"`
		Keyword        string `form:"keyword,optional"`
		Sort           string `form:"sort,optional"`
		Page           int    `form:"page,optional"`
		PageSize       int    `form:"pageSize,optional"`
	}
	ListHospitalsResponse struct {
		Total int64          `json:"total"`
		Items []HospitalInfo `json:"items"`
	}
	// Lightweight hospital lookup for survey fill (collectors + admins).
	SearchHospitalsRequest struct {
		Keyword string `form:"keyword,optional"`
		Limit   int    `form:"limit,optional"`
	}
	HospitalSearchOption struct {
		Id       int64  `json:"id"`
		Name     string `json:"name"`
		Province string `json:"province,omitempty"`
		City     string `json:"city,omitempty"`
		District string `json:"district,omitempty"`
		Level    string `json:"level,omitempty"`
		Type     string `json:"type,omitempty"`
	}
	SearchHospitalsResponse struct {
		Items []HospitalSearchOption `json:"items"`
	}
	// Collector-safe survey prefill for an existing hospital, filtered to the assignment schema.
	SurveyHospitalPrefillRequest struct {
		Id         int64  `path:"id"`
		HospitalId int64  `form:"hospitalId,optional"`
		Name       string `form:"name,optional"`
		Province   string `form:"province,optional"`
		City       string `form:"city,optional"`
	}
	SurveyHospitalPrefillResponse struct {
		Matched    bool                   `json:"matched"`
		Ambiguous  bool                   `json:"ambiguous,omitempty"`
		HospitalId int64                  `json:"hospitalId,omitempty"`
		Matches    []HospitalSearchOption `json:"matches,omitempty"`
		Answers    map[string]interface{} `json:"answers,omitempty"`
	}
	HospitalResponse struct {
		Hospital HospitalInfo `json:"hospital"`
	}
	DashboardHospitalsRequest struct {
		Region         string `form:"region,optional"`
		Province       string `form:"province,optional"`
		City           string `form:"city,optional"`
		Level          string `form:"level,optional"`
		Type           string `form:"type,optional"`
		Status         string `form:"status,optional"`
		DeviceCategory string `form:"deviceCategory,optional"`
		DeviceModel    string `form:"deviceModel,optional"`
		Keyword        string `form:"keyword,optional"`
		// AssayCategory: assay_projects category code (套餐); hospital covers it if any leaf under it is selected.
		AssayCategory string `form:"assayCategory,optional"`
	}
	ProvinceStat struct {
		Name  string `json:"name"`
		Value int    `json:"value"`
	}
	DashboardProvincesRequest struct {
		Region        string `form:"region,optional"`
		AssayCategory string `form:"assayCategory,optional"`
	}
	DashboardProvincesResponse struct {
		Items []ProvinceStat `json:"items"`
	}
)

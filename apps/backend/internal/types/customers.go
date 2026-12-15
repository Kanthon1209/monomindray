package types

type (
	CustomerInfo struct {
		Id           int64  `json:"id"`
		HospitalId   *int64 `json:"hospitalId,omitempty"`
		HospitalName string `json:"hospitalName,omitempty"`
		Name         string `json:"name"`
		Title        string `json:"title,omitempty"`
		Phone        string `json:"phone,omitempty"`
		Email        string `json:"email,omitempty"`
		Remark       string `json:"remark,omitempty"`
		CreatedAt    string `json:"createdAt,omitempty"`
	}
	CustomerUpsertRequest struct {
		HospitalId *int64 `json:"hospitalId,omitempty"`
		Name       string `json:"name"`
		Title      string `json:"title,omitempty"`
		Phone      string `json:"phone,omitempty"`
		Email      string `json:"email,omitempty"`
		Remark     string `json:"remark,omitempty"`
	}
	ListCustomersRequest struct {
		HospitalId int64  `form:"hospitalId,optional"`
		Keyword    string `form:"keyword,optional"`
		Page       int    `form:"page,optional"`
		PageSize   int    `form:"pageSize,optional"`
	}
	ListCustomersResponse struct {
		Total int64          `json:"total"`
		Items []CustomerInfo `json:"items"`
	}
	CustomerResponse struct {
		Customer CustomerInfo `json:"customer"`
	}
)

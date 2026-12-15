package types

type (
	ErrorResponse struct {
		Code int    `json:"code"`
		Msg  string `json:"msg"`
	}
	LoginRequest struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	LoginResponse struct {
		Token string   `json:"token"`
		User  UserInfo `json:"user"`
	}
	SignupRequest struct {
		Name     string `json:"name"`
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	SignupResponse struct {
		Message string   `json:"message"`
		User    UserInfo `json:"user"`
	}
	UserInfo struct {
		Id        int64  `json:"id"`
		Name      string `json:"name"`
		Email     string `json:"email"`
		Role      string `json:"role"`
		Status    string `json:"status"`
		Avatar    string `json:"avatar,omitempty"`
		CreatedAt string `json:"createdAt,omitempty"`
	}
	UpdateUserRequest struct {
		Name   string `json:"name"`
		Email  string `json:"email"`
		Avatar string `json:"avatar,omitempty"`
	}
	GetUserResponse struct {
		User UserInfo `json:"user"`
	}
	ListUsersRequest struct {
		Status   string `form:"status,optional"`
		Page     int    `form:"page,optional"`
		PageSize int    `form:"pageSize,optional"`
	}
	ListUsersResponse struct {
		Total int64      `json:"total"`
		Items []UserInfo `json:"items"`
	}
	ReviewUserRequest struct {
		Id int64 `path:"id"`
	}
	AdminUpdateUserRequest struct {
		Id     int64  `path:"id"`
		Name   string `json:"name"`
		Email  string `json:"email"`
		Role   string `json:"role"`
		Status string `json:"status"`
		Avatar string `json:"avatar,optional"`
	}
	AdminDeleteUserResponse struct {
		Id int64 `json:"id"`
	}
	ReviewUserResponse struct {
		User UserInfo `json:"user"`
	}

	PasswordResetRequestBody struct {
		Email string `json:"email"`
	}
	PasswordResetRequestResponse struct {
		Message string `json:"message"`
	}
	PasswordResetValidateRequest struct {
		Token string `form:"token"`
	}
	PasswordResetValidateResponse struct {
		Valid bool   `json:"valid"`
		Email string `json:"email,omitempty"`
		Msg   string `json:"msg,omitempty"`
	}
	PasswordResetConfirmRequest struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	PasswordResetConfirmResponse struct {
		Message string `json:"message"`
	}
	PasswordResetInfo struct {
		Id             int64  `json:"id"`
		UserId         int64  `json:"userId"`
		Name           string `json:"name"`
		Email          string `json:"email"`
		Role           string `json:"role"`
		Status         string `json:"status"`
		RequestedAt    string `json:"requestedAt"`
		ReviewedAt     string `json:"reviewedAt,omitempty"`
		ReviewedBy     int64  `json:"reviewedBy,omitempty"`
		RejectReason   string `json:"rejectReason,omitempty"`
		TokenExpiresAt string `json:"tokenExpiresAt,omitempty"`
		ResetToken     string `json:"resetToken,omitempty"`
		ResetPath      string `json:"resetPath,omitempty"`
	}
	ListPasswordResetRequestsRequest struct {
		Status   string `form:"status,optional"`
		Page     int    `form:"page,optional"`
		PageSize int    `form:"pageSize,optional"`
	}
	ListPasswordResetRequestsResponse struct {
		Total int64               `json:"total"`
		Items []PasswordResetInfo `json:"items"`
	}
	ReviewPasswordResetRequest struct {
		Id     int64  `path:"id"`
		Reason string `json:"reason,optional"`
	}
	ReviewPasswordResetResponse struct {
		Item PasswordResetInfo `json:"item"`
	}

	OkResponse struct {
		Ok bool `json:"ok"`
	}
)

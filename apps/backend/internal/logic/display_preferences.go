package logic

import (
	"context"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func displayAdminID(ctx context.Context) (int64, error) {
	if err := requireAdminCtx(ctx); err != nil {
		return 0, err
	}
	id, err := authx.UserIDFromCtx(ctx)
	if err != nil || id <= 0 {
		return 0, ErrUnauthorized
	}
	return id, nil
}

func displayResponse(prefs *model.DisplayPreferences, err error) (*types.DisplayPreferencesResponse, error) {
	if err != nil {
		return nil, ErrInternal
	}
	if prefs == nil {
		return nil, ErrForbidden
	}
	return &types.DisplayPreferencesResponse{
		ShowUnsetStageCustomers: prefs.ShowUnsetStageCustomers,
		ShowSubmissionLog:       prefs.ShowSubmissionLog,
	}, nil
}

func GetDisplayPreferences(ctx context.Context, users model.UserModel) (*types.DisplayPreferencesResponse, error) {
	id, err := displayAdminID(ctx)
	if err != nil {
		return nil, err
	}
	return displayResponse(users.GetDisplayPreferences(ctx, id))
}

func UpdateDisplayPreferences(ctx context.Context, users model.UserModel, req *types.UpdateDisplayPreferencesRequest) (*types.DisplayPreferencesResponse, error) {
	id, err := displayAdminID(ctx)
	if err != nil {
		return nil, err
	}
	if req.ShowUnsetStageCustomers == nil && req.ShowSubmissionLog == nil {
		return nil, NewCodeError(400, "请选择要更新的设置")
	}
	return displayResponse(users.UpdateDisplayPreferences(ctx, id, req.ShowUnsetStageCustomers, req.ShowSubmissionLog))
}

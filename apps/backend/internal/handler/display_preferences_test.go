package handler

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"mindray/internal/logic"
	"mindray/internal/model"
	"mindray/internal/svc"
	"mindray/internal/types"
)

type preferenceUsers struct {
	model.UserModel
	values map[int64]model.DisplayPreferences
}

func (u preferenceUsers) GetDisplayPreferences(_ context.Context, id int64) (*model.DisplayPreferences, error) {
	p, ok := u.values[id]
	if !ok {
		return nil, nil
	}
	return &p, nil
}

func (u preferenceUsers) UpdateDisplayPreferences(ctx context.Context, id int64, unset, log *bool) (*model.DisplayPreferences, error) {
	p, _ := u.GetDisplayPreferences(ctx, id)
	if p == nil {
		return nil, nil
	}
	if unset != nil {
		p.ShowUnsetStageCustomers = *unset
	}
	if log != nil {
		p.ShowSubmissionLog = *log
	}
	u.values[id] = *p
	return p, nil
}

func TestDisplayPreferences(t *testing.T) {
	users := preferenceUsers{values: map[int64]model.DisplayPreferences{
		1: {ShowSubmissionLog: true, ShowUnsetStageCustomers: true},
		2: {ShowSubmissionLog: true},
	}}
	ctx := context.WithValue(context.WithValue(context.Background(), "role", "admin"), "userId", int64(1))
	sc := &svc.ServiceContext{UserModel: users}
	req := httptest.NewRequest("PUT", "/api/v1/user/display-preferences",
		strings.NewReader(`{"showSubmissionLog":false,"userId":2}`)).WithContext(ctx)
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	UpdateDisplayPreferencesHandler(sc)(w, req)
	var got types.DisplayPreferencesResponse
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &got) != nil || got.ShowSubmissionLog || !got.ShowUnsetStageCustomers || !users.values[2].ShowSubmissionLog {
		t.Fatalf("expected a partial update for the signed-in admin only: %d %s", w.Code, w.Body.String())
	}
	if _, err := logic.UpdateDisplayPreferences(ctx, users, &types.UpdateDisplayPreferencesRequest{}); logic.HTTPStatus(err) != 400 {
		t.Fatal("empty update accepted")
	}
	for _, denied := range []context.Context{
		context.WithValue(ctx, "role", "collector"),
		context.WithValue(ctx, "userId", int64(3)), // no longer an approved administrator
	} {
		if _, err := logic.GetDisplayPreferences(denied, users); logic.HTTPStatus(err) != 403 {
			t.Fatal("unauthorized read")
		}
		update := &types.UpdateDisplayPreferencesRequest{ShowSubmissionLog: new(bool)}
		if _, err := logic.UpdateDisplayPreferences(denied, users, update); logic.HTTPStatus(err) != 403 {
			t.Fatal("unauthorized update")
		}
	}
}
